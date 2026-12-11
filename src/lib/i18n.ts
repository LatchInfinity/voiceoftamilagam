import ta from "@/locales/ta.json";
import en from "@/locales/en.json";

export type LanguageCode = "ta" | "en";

interface TranslationTree {
  [key: string]: string | TranslationTree;
}
type TranslationParams = Record<string, string | number>;

export const DEFAULT_LANGUAGE: LanguageCode = "ta";
export const DEFAULT_INTERFACE_LANGUAGE: LanguageCode = "en";
export const LANGUAGE_COOKIE = "kural-language";
export const LANGUAGE_STORAGE_KEY = "kural-language";

export const SUPPORTED_LANGUAGES: { code: LanguageCode; label: string; nativeLabel: string }[] = [
  { code: "ta", label: "Tamil", nativeLabel: "Tamil" },
  { code: "en", label: "English", nativeLabel: "English" },
];

const DICTIONARIES: Record<LanguageCode, TranslationTree> = { ta, en };

const CATEGORY_TO_KEY: Record<string, string> = {
  "": "allNews",
  "__district__": "districtNews",
  "All News": "allNews",
  "District News": "districtNews",
  "Politics": "politics",
  "Business": "business",
  "Technology": "technology",
  "Sports": "sports",
  "Education": "education",
  "Agriculture": "agriculture",
  "Weather": "weather",
  "Transport": "transport",
  "Accident": "accident",
  "Crime": "crime",
  "Government": "government",
  "Local": "local",
  "politics": "politics",
  "business": "business",
  "technology": "technology",
  "sports": "sports",
  "education": "education",
  "agriculture": "agriculture",
  "weather": "weather",
  "transport": "transport",
  "accident": "accident",
  "crime": "crime",
  "government": "government",
  "local": "local",
  "தமிழ்நாடு அரசியல்": "politics",
  "தமிழ்நாடு வணிகம்": "business",
  "தமிழ்நாடு தொழில்நுட்பம்": "technology",
  "தமிழ்நாடு விளையாட்டு": "sports",
  "தமிழ்நாடு கல்வி": "education",
  "தமிழ்நாடு வேளாண்மை": "agriculture",
  "தமிழ்நாடு வானிலை": "weather",
  "தமிழ்நாடு போக்குவரத்து": "transport",
  "தமிழ்நாடு விபத்து": "accident",
  "தமிழ்நாடு குற்றம்": "crime",
  "தமிழ்நாடு அரசு": "government",
  "தமிழ்நாடு உள்ளூர்": "local",
};

const KNOWN_MESSAGE_TO_KEY: Record<string, string> = {
  "Username must be at least 3 characters": "auth.usernameMin",
  "Invalid email address": "auth.invalidEmail",
  "Email address is required": "auth.emailRequired",
  "Please enter a valid email address.": "auth.invalidEmail",
  "Full name is required": "auth.fullNameRequired",
  "Full name must be at least 3 characters": "auth.fullNameMin",
  "Full name must be at most 60 characters": "auth.fullNameMax",
  "Full name can contain letters and spaces only": "auth.fullNameLettersOnly",
  "Password must be at least 8 characters": "auth.passwordMin",
  "Password is required": "auth.passwordRequired",
  "Password is too long": "auth.passwordTooLong",
  "Password must contain at least one uppercase letter": "auth.passwordUppercase",
  "Password must contain at least one lowercase letter": "auth.passwordLowercase",
  "Password must contain at least one number": "auth.passwordNumber",
  "Password must contain at least one special character": "auth.passwordSpecial",
  "Confirm password is required": "auth.confirmPasswordRequired",
  "Passwords do not match.": "profile.passwordMismatch",
  "Invalid email or password.": "auth.invalidCredentials",
  "Please verify your email before logging in.": "auth.emailNotVerified",
  "Email already registered": "auth.emailAlreadyRegistered",
  "No account found with this email": "auth.noAccount",
  "Mobile number already registered": "auth.mobileAlreadyRegistered",
  "No account found with this mobile number": "auth.noAccount",
  "Use the demo mobile number": "auth.useDemoNumber",
  "Invalid demo credentials": "auth.invalidDemoCredentials",
  "Incorrect password": "auth.incorrectPassword",
  "Not logged in": "auth.notLoggedIn",
  "Current password is incorrect": "profile.currentPasswordIncorrect",
  "Mobile number is required": "auth.mobileRequired",
  "Invalid mobile number": "auth.invalidMobileNumber",
  "Mobile number must contain exactly 10 digits.": "auth.mobileTenDigits",
  "Mobile number must start with 6, 7, 8, or 9": "auth.mobileStartsWith",
  "Invalid date of birth": "auth.invalidDateOfBirth",
  "Date of birth is required": "auth.dateOfBirthRequired",
  "Please enter a valid date of birth": "auth.invalidDateOfBirth",
  "Date of birth cannot be in the future": "auth.dateOfBirthFuture",
  "You must be at least 13 years old": "auth.minimumAge",
  "No audio selected.": "audio.noSelected",
  "Audio playback failed. Please try again.": "audio.playbackFailed",
  "Tap play to start audio.": "audio.tapPlay",
  "Audio playback could not start.": "audio.playbackCouldNotStart",
  "Unable to generate audio.": "audio.generateFailed",
  "Account is blocked": "auth.accountBlocked",
  "Email provider is not configured": "auth.emailProviderNotConfigured",
  "Invalid or expired verification code": "auth.invalidOrExpiredCode",
  "Invalid verification code": "auth.invalidVerificationCode",
  "OTP expired. Please request a new one.": "auth.otpExpired",
  "PostgreSQL is not configured": "auth.databaseNotConfigured",
  "Too many OTP requests. Please try again later.": "auth.tooManyOtpRequests",
  "Too many verification attempts. Please try again later.": "auth.tooManyVerificationAttempts",
  "Too many verification attempts. Please request a new OTP.": "auth.tooManyVerificationAttempts",
  "Too many login attempts. Please try again later.": "auth.tooManyLoginAttempts",
  "Please wait before requesting another OTP.": "auth.otpCooldown",
  "Sign in with your mobile number and password": "auth.signInPrompt",
  "Invalid mobile number or password.": "auth.invalidMobileCredentials",
  "This account has no password yet. Use Forgot password to set one.": "auth.noPasswordYet",
  "Phone verification is not configured": "auth.phoneVerificationUnavailable",
  "Phone verification is unavailable": "auth.phoneVerificationUnavailable",
  "Unable to send verification code": "auth.phoneVerificationUnavailable",
  "Too many verification attempts": "auth.tooManyVerificationAttempts",
};

export function isLanguageCode(value: string | null | undefined): value is LanguageCode {
  return value === "ta" || value === "en";
}

export function coerceLanguage(value: string | null | undefined): LanguageCode {
  return isLanguageCode(value) ? value : DEFAULT_LANGUAGE;
}

function readCookieLanguage(cookieValue: string): LanguageCode | null {
  const match = cookieValue.match(new RegExp(`(?:^|; )${LANGUAGE_COOKIE}=([^;]*)`));
  const value = match ? decodeURIComponent(match[1]) : "";
  return isLanguageCode(value) ? value : null;
}

export function getStoredLanguage(): LanguageCode {
  if (typeof window === "undefined") return DEFAULT_LANGUAGE;
  try {
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (isLanguageCode(stored)) return stored;
  } catch {}

  try {
    return readCookieLanguage(document.cookie) || DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

function getPathValue(tree: TranslationTree, key: string): string | null {
  let current: unknown = tree;
  for (const part of key.split(".")) {
    if (!current || typeof current !== "object" || !(part in current)) return null;
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : null;
}

function formatTemplate(value: string, params?: TranslationParams): string {
  if (!params) return value;

  return value
    .replace(/\{(\w+),\s*plural,\s*one\s*\{([^{}]*)\}\s*other\s*\{([^{}]*)\}\}/g, (_match, name: string, one: string, other: string) => {
      const raw = params[name];
      const count = typeof raw === "number" ? raw : Number(raw);
      return count === 1 ? one : other;
    })
    .replace(/\{(\w+)\}/g, (_match, name: string) => {
      const raw = params[name];
      return raw === undefined || raw === null ? "" : String(raw);
    });
}

export function translate(language: LanguageCode, key: string, params?: TranslationParams): string {
  const value = getPathValue(DICTIONARIES[language], key)
    ?? getPathValue(DICTIONARIES[DEFAULT_LANGUAGE], key)
    ?? getPathValue(DICTIONARIES.en, key)
    ?? key;
  return formatTemplate(value, params);
}

export function knownMessageKey(message: string | null | undefined): string | null {
  if (!message) return null;
  return KNOWN_MESSAGE_TO_KEY[message] || null;
}

export function categoryKey(category: string | null | undefined): string {
  if (!category) return "allNews";
  return CATEGORY_TO_KEY[category] || category.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function translateCategory(category: string | null | undefined, language: LanguageCode = DEFAULT_INTERFACE_LANGUAGE): string {
  if (!category) return translate(language, "categories.allNews");
  const key = CATEGORY_TO_KEY[category];
  if (key) return translate(language, `categories.${key}`);
  return category.replace("தமிழ்நாடு ", language === "en" ? "Tamil Nadu " : "");
}

export function formatDateForLanguage(value: string | Date | undefined, language: LanguageCode, options: Intl.DateTimeFormatOptions = {}): string {
  if (!value) return translate(language, "time.latest");
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return typeof value === "string" ? value : translate(language, "time.latest");
  return new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", options).format(date);
}

export function formatTimeForLanguage(value: string | Date | undefined, language: LanguageCode, options: Intl.DateTimeFormatOptions = {}): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat(language === "ta" ? "ta-IN" : "en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    ...options,
  }).format(date);
}

export function formatRelativeTime(value: string | number | Date | undefined, language: LanguageCode, compact = false): string {
  if (!value) return translate(language, "time.latest");
  const date = value instanceof Date ? value : new Date(value);
  const time = date.getTime();
  if (!Number.isFinite(time)) return translate(language, "time.latest");

  const mins = Math.max(0, Math.floor((Date.now() - time) / 60000));
  if (mins < 1) return compact ? translate(language, "time.now") : translate(language, "time.justNow");
  if (mins < 60) {
    if (compact) return language === "ta" ? `${mins} நி` : `${mins}m`;
    return language === "ta" ? `${mins} நிமிடம் முன்` : `${mins} ${mins === 1 ? "min" : "mins"} ago`;
  }

  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    if (compact) return language === "ta" ? `${hours} ம` : `${hours}h`;
    return language === "ta" ? `${hours} மணி முன்` : `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }

  const days = Math.floor(hours / 24);
  if (compact) return language === "ta" ? `${days} நா` : `${days}d`;
  return language === "ta" ? `${days} நாள் முன்` : `${days} ${days === 1 ? "day" : "days"} ago`;
}
