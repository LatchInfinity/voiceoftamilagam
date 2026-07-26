"use client";
import { useEffect, useMemo, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Calendar, CheckCircle2, Languages, LockKeyhole, Mail, Phone, XCircle } from "lucide-react";
import { useUserStore } from "@/store/user-store";
import { useLanguage } from "@/components/language-provider";
import { knownMessageKey } from "@/lib/i18n";
import {
  dateOfBirthValidationError,
  emailValidationError,
  fullNameValidationError,
  isValidOtp,
  mobileNumberValidationError,
  normalizeDateOfBirth,
  normalizeEmail,
  normalizeFullName,
  normalizeMobileNumber,
  passwordStrength,
  passwordValidationError,
} from "@/lib/auth/validation";

type AuthMode = "signin" | "signup" | "forgot";
type AuthStep = "form" | "otp";
type Translate = (key: string, params?: Record<string, string | number>) => string;

function authErrorMessage(t: Translate, error: string | undefined): string {
  const key = knownMessageKey(error);
  return key ? t(key) : error || t("auth.loginFailed");
}

function maxDateForMinimumAge(): string {
  const date = new Date();
  date.setFullYear(date.getFullYear() - 13);
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function strengthKey(strength: "Weak" | "Medium" | "Strong"): string {
  return `auth.strength${strength}`;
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

function PasswordStrength({
  password,
  t,
}: {
  password: string;
  t: Translate;
}) {
  if (!password) return null;

  const strength = passwordStrength(password);
  const width = strength === "Strong" ? "100%" : strength === "Medium" ? "66%" : "33%";
  const color = strength === "Strong" ? "bg-green-500" : strength === "Medium" ? "bg-yellow-500" : "bg-red-500";

  return (
    <div className="space-y-1">
      <div className="h-1.5 rounded-full bg-surface-highlight overflow-hidden">
        <div className={`h-full ${color} transition-all`} style={{ width }} />
      </div>
      <p className="text-[11px] text-foreground-secondary/70">
        {t("auth.passwordStrength")}: <span className="font-semibold text-foreground-secondary">{t(strengthKey(strength))}</span>
      </p>
    </div>
  );
}

export default function LoginForm() {
  const requestOtp = useUserStore((s) => s.requestOtp);
  const verifyOtp = useUserStore((s) => s.verifyOtp);
  const login = useUserStore((s) => s.login);
  const resetPassword = useUserStore((s) => s.resetPassword);
  const { language, setLanguage, t } = useLanguage();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [step, setStep] = useState<AuthStep>("form");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [remainingResends, setRemainingResends] = useState<number | null>(null);

  const normalizedName = normalizeFullName(name);
  const normalizedEmail = normalizeEmail(email);
  const normalizedMobile = normalizeMobileNumber(mobileNumber);
  const normalizedDateOfBirth = normalizeDateOfBirth(dateOfBirth);
  const emailError = emailValidationError(normalizedEmail);
  const nameError = fullNameValidationError(normalizedName);
  const mobileError = mobileNumberValidationError(normalizedMobile);
  const dobError = dateOfBirthValidationError(normalizedDateOfBirth);
  const passwordError = passwordValidationError(password);
  const confirmPasswordError = confirmPassword
    ? password === confirmPassword ? "" : t("profile.passwordMismatch")
    : t("auth.confirmPasswordRequired");

  const signinValid = !emailError && Boolean(password);
  const signupValid = !nameError && !emailError && !mobileError && !dobError && !passwordError && !confirmPasswordError;
  const forgotEmailValid = !emailError;
  const otpValid = isValidOtp(otp);

  const maxDateOfBirth = useMemo(() => maxDateForMinimumAge(), []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const applyOtpMeta = (result: { resendCooldownSeconds?: number; remainingResends?: number }) => {
    setCooldown(result.resendCooldownSeconds || 60);
    setRemainingResends(typeof result.remainingResends === "number" ? result.remainingResends : null);
  };

  const clearMessages = () => {
    setError("");
    setNotice("");
  };

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setStep("form");
    setOtp("");
    setPassword("");
    setConfirmPassword("");
    setSubmitted(false);
    setCooldown(0);
    setRemainingResends(null);
    clearMessages();
    if (nextMode !== "signup") {
      setName("");
      setMobileNumber("");
      setDateOfBirth("");
    }
  };

  const toggleLanguage = () => {
    setLanguage(language === "ta" ? "en" : "ta");
  };

  const handleSignin = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!signinValid) return;

    setLoading(true);
    const result = await login(normalizedEmail, password, rememberMe);
    setLoading(false);
    if (!result.success) setError(authErrorMessage(t, result.error));
  };

  const handleSignupContinue = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!signupValid) return;

    setLoading(true);
    const result = await requestOtp({
      email: normalizedEmail,
      purpose: "signup",
      name: normalizedName,
      mobileNumber: normalizedMobile,
      dateOfBirth: normalizedDateOfBirth,
      password,
      confirmPassword,
    });
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }

    setName(normalizedName);
    setEmail(normalizedEmail);
    setMobileNumber(normalizedMobile);
    setDateOfBirth(normalizedDateOfBirth);
    setStep("otp");
    setSubmitted(false);
    setNotice(result.dummy ? t("auth.dummyOtpNotice") : `${t("auth.codeSent")} ${t("auth.otpExpires")}`);
    applyOtpMeta(result);
  };

  const handleForgotRequest = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!forgotEmailValid) return;

    setLoading(true);
    const result = await requestOtp({ email: normalizedEmail, purpose: "password-reset" });
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }

    setEmail(normalizedEmail);
    setStep("otp");
    setPassword("");
    setConfirmPassword("");
    setSubmitted(false);
    setNotice(result.dummy ? t("auth.dummyOtpNotice") : `${t("auth.codeSent")} ${t("auth.otpExpires")}`);
    applyOtpMeta(result);
  };

  const handleVerifySignup = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!otpValid) {
      setError(t("auth.invalidVerificationCode"));
      return;
    }

    setLoading(true);
    const result = await verifyOtp(normalizedEmail, otp, normalizedName, normalizedMobile, normalizedDateOfBirth, password, confirmPassword);
    setLoading(false);
    if (!result.success) setError(authErrorMessage(t, result.error));
  };

  const handleResetPassword = async (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    clearMessages();
    if (!otpValid || passwordError || confirmPasswordError) return;

    setLoading(true);
    const result = await resetPassword(normalizedEmail, otp, password, confirmPassword);
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }

    setMode("signin");
    setStep("form");
    setOtp("");
    setPassword("");
    setConfirmPassword("");
    setSubmitted(false);
    setNotice(t("auth.passwordResetSuccess"));
  };

  const handleResend = async () => {
    if (cooldown > 0 || remainingResends === 0) return;
    clearMessages();
    setLoading(true);
    const result = mode === "forgot"
      ? await requestOtp({ email: normalizedEmail, purpose: "password-reset" })
      : await requestOtp({
        email: normalizedEmail,
        purpose: "signup",
        name: normalizedName,
        mobileNumber: normalizedMobile,
        dateOfBirth: normalizedDateOfBirth,
        password,
        confirmPassword,
      });
    setLoading(false);
    if (!result.success) {
      setError(authErrorMessage(t, result.error));
      return;
    }
    setNotice(result.dummy ? t("auth.dummyOtpNotice") : `${t("auth.codeSent")} ${t("auth.otpExpires")}`);
    applyOtpMeta(result);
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
          <h1 className="text-xl font-bold text-foreground">{mode === "forgot" ? t("auth.resetPassword") : t("auth.welcome")}</h1>
          <p className="text-sm text-foreground-secondary/60 mt-1">
            {mode === "forgot" ? t("auth.resetCodePrompt") : mode === "signup" ? t("auth.signUpPrompt") : t("auth.signInPrompt")}
          </p>
        </div>

        {step === "form" && mode !== "forgot" && renderModeTabs()}

        {step === "form" && mode === "signin" && (
          <form onSubmit={handleSignin} className="space-y-4">
            <ValidatedField
              label={t("auth.emailAddress")}
              type="email"
              value={email}
              error={emailError}
              submitted={submitted}
              onChange={(event) => setEmail(event.currentTarget.value)}
              onBlur={() => setEmail(normalizedEmail)}
              placeholder="user@gmail.com"
              autoComplete="email"
              leftIcon={<Mail size={13} />}
            />

            <ValidatedField
              label={t("auth.password")}
              type="password"
              value={password}
              error={password ? "" : t("auth.passwordRequired")}
              submitted={submitted}
              onChange={(event) => setPassword(event.currentTarget.value)}
              placeholder={t("auth.passwordPlaceholder")}
              autoComplete="current-password"
              leftIcon={<LockKeyhole size={13} />}
            />

            <div className="flex items-center justify-between gap-3 text-xs text-foreground-secondary/70">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.currentTarget.checked)}
                  className="h-3.5 w-3.5 accent-accent"
                />
                {t("auth.rememberMe")}
              </label>
              <button type="button" onClick={() => switchMode("forgot")} className="font-semibold text-accent hover:underline">
                {t("auth.forgotPassword")}
              </button>
            </div>

            {notice && <p className="text-xs text-foreground-secondary/70 bg-surface border border-border rounded-sm px-3 py-2">{notice}</p>}
            {error && <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>}

            <button
              type="submit"
              disabled={loading || !signinValid}
              className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.signIn")}
            </button>
          </form>
        )}

        {step === "form" && mode === "signup" && (
          <form onSubmit={handleSignupContinue} className="space-y-4">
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
            />

            <ValidatedField
              label={t("auth.emailAddress")}
              type="email"
              value={email}
              error={emailError}
              submitted={submitted}
              onChange={(event) => setEmail(event.currentTarget.value)}
              onBlur={() => setEmail(normalizedEmail)}
              placeholder="user@gmail.com"
              autoComplete="email"
              leftIcon={<Mail size={13} />}
            />

            <ValidatedField
              label={t("profile.mobileNumber")}
              type="tel"
              inputMode="numeric"
              value={mobileNumber}
              error={mobileError}
              submitted={submitted}
              onChange={(event) => setMobileNumber(event.currentTarget.value.replace(/\D/g, "").slice(0, 10))}
              placeholder={t("auth.mobilePlaceholder")}
              autoComplete="tel"
              leftIcon={<Phone size={13} />}
            />

            <ValidatedField
              label={t("profile.dateOfBirth")}
              type="date"
              value={dateOfBirth}
              error={dobError}
              submitted={submitted}
              onChange={(event) => setDateOfBirth(event.currentTarget.value)}
              max={maxDateOfBirth}
              autoComplete="bday"
              leftIcon={<Calendar size={13} />}
            />

            <ValidatedField
              label={t("auth.password")}
              type="password"
              value={password}
              error={passwordError}
              submitted={submitted}
              onChange={(event) => setPassword(event.currentTarget.value)}
              placeholder={t("auth.passwordPlaceholder")}
              autoComplete="new-password"
              leftIcon={<LockKeyhole size={13} />}
            />
            <PasswordStrength password={password} t={t} />

            <ValidatedField
              label={t("auth.confirmPassword")}
              type="password"
              value={confirmPassword}
              error={confirmPasswordError}
              submitted={submitted}
              onChange={(event) => setConfirmPassword(event.currentTarget.value)}
              placeholder={t("auth.confirmPassword")}
              autoComplete="new-password"
              leftIcon={<LockKeyhole size={13} />}
            />

            {error && <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>}

            <button
              type="submit"
              disabled={loading || !signupValid}
              className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.continue")}
            </button>
          </form>
        )}

        {step === "form" && mode === "forgot" && (
          <form onSubmit={handleForgotRequest} className="space-y-4">
            <ValidatedField
              label={t("auth.emailAddress")}
              type="email"
              value={email}
              error={emailError}
              submitted={submitted}
              onChange={(event) => setEmail(event.currentTarget.value)}
              onBlur={() => setEmail(normalizedEmail)}
              placeholder="user@gmail.com"
              autoComplete="email"
              leftIcon={<Mail size={13} />}
            />

            {error && <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>}

            <button
              type="submit"
              disabled={loading || !forgotEmailValid}
              className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? t("common.loading") : t("auth.sendResetCode")}
            </button>
            <button type="button" onClick={() => switchMode("signin")} className="w-full text-xs font-semibold text-accent hover:underline">
              {t("common.back")}
            </button>
          </form>
        )}

        {step === "otp" && (
          <form onSubmit={mode === "forgot" ? handleResetPassword : handleVerifySignup} className="space-y-4">
            <div className="flex items-center gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-xs text-foreground-secondary">
              <Mail size={13} />
              <span className="truncate">{normalizedEmail}</span>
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

            {mode === "forgot" && (
              <>
                <ValidatedField
                  label={t("auth.newPassword")}
                  type="password"
                  value={password}
                  error={passwordError}
                  submitted={submitted}
                  onChange={(event) => setPassword(event.currentTarget.value)}
                  placeholder={t("auth.passwordPlaceholder")}
                  autoComplete="new-password"
                  leftIcon={<LockKeyhole size={13} />}
                />
                <PasswordStrength password={password} t={t} />
                <ValidatedField
                  label={t("auth.confirmPassword")}
                  type="password"
                  value={confirmPassword}
                  error={confirmPasswordError}
                  submitted={submitted}
                  onChange={(event) => setConfirmPassword(event.currentTarget.value)}
                  placeholder={t("auth.confirmPassword")}
                  autoComplete="new-password"
                  leftIcon={<LockKeyhole size={13} />}
                />
              </>
            )}

            {notice && <p className="text-xs text-foreground-secondary/70 bg-surface border border-border rounded-sm px-3 py-2">{notice}</p>}
            {error && <p className="text-xs text-accent bg-accent/5 border border-accent/10 rounded-sm px-3 py-2">{error}</p>}

            <button
              type="submit"
              disabled={loading || !otpValid || (mode === "forgot" && (Boolean(passwordError) || Boolean(confirmPasswordError)))}
              className="w-full py-2.5 rounded-sm bg-accent text-white text-sm font-semibold hover:bg-accent-soft transition-colors cursor-pointer disabled:opacity-60"
            >
              {loading ? t("common.loading") : mode === "forgot" ? t("auth.resetPassword") : t("auth.verifyAndCreate")}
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
