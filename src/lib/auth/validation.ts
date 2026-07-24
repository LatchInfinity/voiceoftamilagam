import type { LanguageCode } from "@/lib/i18n";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_RE = /^\+?[1-9]\d{6,14}$/;
const OTP_RE = /^\d{6}$/;
const DATE_OF_BIRTH_RE = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email) && email.length <= 254;
}

export function normalizeMobileNumber(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/[\s().-]/g, "").slice(0, 20);
}

export function isValidMobileNumber(mobileNumber: string): boolean {
  return MOBILE_RE.test(mobileNumber);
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
  return parsed.getTime() <= today ? parsed : null;
}

export function isValidDateOfBirth(value: string): boolean {
  return Boolean(parseDateOfBirth(value));
}

export function isValidOtp(otp: unknown): otp is string {
  return typeof otp === "string" && OTP_RE.test(otp.trim());
}

export function normalizeName(name: unknown, email: string): string {
  const value = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
  if (value.length >= 2 && value.length <= 80) return value;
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
  if (trimmed.startsWith("/uploads/profile/")) return trimmed.slice(0, 260);
  if (/^https:\/\/[^\s]+$/i.test(trimmed)) return trimmed.slice(0, 500);
  return "";
}
