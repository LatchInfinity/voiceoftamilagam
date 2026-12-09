import type { LanguageCode } from "@/lib/i18n";

export type PasswordStrength = "Weak" | "Medium" | "Strong";

const EMAIL_RE = /^(?=.{1,254}$)(?=.{1,64}@)[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i;
const FULL_NAME_RE = /^[\p{L} ]+$/u;
const MOBILE_RE = /^[6-9]\d{9}$/;
const OTP_RE = /^\d{6}$/;
const DATE_OF_BIRTH_RE = /^\d{4}-\d{2}-\d{2}$/;
const PASSWORD_MAX_LENGTH = 200;
const MINIMUM_AGE = 13;
const MOBILE_AUTH_EMAIL_DOMAIN = "mobile.kural.local";

export function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email) && email.length <= 254;
}

export function emailValidationError(email: string): string {
  if (!email) return "Email address is required";
  return isValidEmail(email) ? "" : "Please enter a valid email address.";
}

export function normalizeFullName(name: unknown): string {
  return typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
}

export function isValidFullName(name: string): boolean {
  return name.length >= 3 && name.length <= 60 && FULL_NAME_RE.test(name);
}

export function fullNameValidationError(name: string): string {
  if (!name) return "Full name is required";
  if (name.length < 3) return "Full name must be at least 3 characters";
  if (name.length > 60) return "Full name must be at most 60 characters";
  if (!FULL_NAME_RE.test(name)) return "Full name can contain letters and spaces only";
  return "";
}

export function normalizeMobileNumber(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\D/g, "").slice(0, 20);
}

export function isValidMobileNumber(mobileNumber: string): boolean {
  return MOBILE_RE.test(mobileNumber);
}

export function mobileNumberValidationError(mobileNumber: string): string {
  if (!mobileNumber) return "Mobile number is required";
  if (!/^\d+$/.test(mobileNumber)) return "Mobile number must contain exactly 10 digits.";
  if (mobileNumber.length !== 10) return "Mobile number must contain exactly 10 digits.";
  if (!/^[6-9]/.test(mobileNumber)) return "Mobile number must start with 6, 7, 8, or 9";
  return "";
}

export function mobileNumberToAuthEmail(mobileNumber: string): string {
  return `${mobileNumber}@${MOBILE_AUTH_EMAIL_DOMAIN}`;
}

export function isInternalMobileAuthEmail(email: string): boolean {
  return email.toLowerCase().endsWith(`@${MOBILE_AUTH_EMAIL_DOMAIN}`);
}

export function normalizeDateOfBirth(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function parseDateOfBirth(value: unknown): Date | null {
  const normalized = normalizeDateOfBirth(value);
  if (!DATE_OF_BIRTH_RE.test(normalized)) return null;

  const [year, month, day] = normalized.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) {
    return null;
  }

  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (parsed.getTime() > today) return null;

  const minimumBirthDate = new Date(Date.UTC(now.getUTCFullYear() - MINIMUM_AGE, now.getUTCMonth(), now.getUTCDate()));
  return parsed.getTime() <= minimumBirthDate.getTime() ? parsed : null;
}

export function isValidDateOfBirth(value: string): boolean {
  return Boolean(parseDateOfBirth(value));
}

export function dateOfBirthValidationError(value: string): string {
  if (!value) return "Date of birth is required";
  if (!DATE_OF_BIRTH_RE.test(value)) return "Please enter a valid date of birth";
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year
    || parsed.getUTCMonth() !== month - 1
    || parsed.getUTCDate() !== day
  ) {
    return "Please enter a valid date of birth";
  }
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (parsed.getTime() > today) return "Date of birth cannot be in the future";
  const minimumBirthDate = new Date(Date.UTC(now.getUTCFullYear() - MINIMUM_AGE, now.getUTCMonth(), now.getUTCDate()));
  if (parsed.getTime() > minimumBirthDate.getTime()) return "You must be at least 13 years old";
  return "";
}

export function isValidOtp(otp: unknown): otp is string {
  return typeof otp === "string" && OTP_RE.test(otp.trim());
}

export function passwordErrors(password: unknown): string[] {
  if (typeof password !== "string") return ["Password is required"];

  const errors: string[] = [];
  if (!password) errors.push("Password is required");
  if (password.length < 8) errors.push("Password must be at least 8 characters");
  if (password.length > PASSWORD_MAX_LENGTH) errors.push("Password is too long");
  if (!/[A-Z]/.test(password)) errors.push("Password must contain at least one uppercase letter");
  if (!/[a-z]/.test(password)) errors.push("Password must contain at least one lowercase letter");
  if (!/\d/.test(password)) errors.push("Password must contain at least one number");
  if (!/[^A-Za-z0-9]/.test(password)) errors.push("Password must contain at least one special character");
  return errors;
}

export function passwordValidationError(password: unknown): string {
  return passwordErrors(password)[0] || "";
}

export function isStrongPassword(password: unknown): password is string {
  return typeof password === "string" && passwordErrors(password).length === 0;
}

export function passwordStrength(password: string): PasswordStrength {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[A-Z]/.test(password)) score += 1;
  if (/[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  if (score >= 6) return "Strong";
  if (score >= 4 && password.length >= 8) return "Medium";
  return "Weak";
}

export function normalizeName(name: unknown, email: string): string {
  const value = normalizeFullName(name);
  if (isValidFullName(value)) return value;
  const local = email.split("@")[0]?.replace(/[._-]+/g, " ").trim() || "Kural Reader";
  return local
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
    .slice(0, 80) || "Kural Reader";
}

export function isLanguagePreference(value: unknown): value is LanguageCode {
  return value === "ta" || value === "en";
}

export function normalizeArticleId(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 160) : "";
}

export function normalizeProfileImage(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^\/api\/upload\/profile\/profile-[a-f0-9-]{36}$/.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/uploads/profile/")) return trimmed.slice(0, 260);
  if (/^https:\/\/[^\s]+$/i.test(trimmed)) return trimmed.slice(0, 500);
  return "";
}
