import crypto from "crypto";
import { hmac } from "@/lib/auth/crypto";

export const OTP_TTL_MS = 5 * 60 * 1000;
export const MAX_OTP_ATTEMPTS = 5;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_OTP_REQUESTS_PER_WINDOW = 4;
export const OTP_REQUEST_WINDOW_MS = 15 * 60 * 1000;

export type AuthOtpPurpose = "LOGIN" | "SIGNUP" | "PASSWORD_RESET";

function getOtpSecret(): string {
  const secret = process.env.OTP_SECRET || process.env.AUTH_SECRET || process.env.JWT_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("OTP_SECRET or AUTH_SECRET must be at least 32 characters in production");
  }
  return "kural-dev-otp-secret-change-before-production";
}

export function generateOtp(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

export function hashOtp(email: string, otp: string): string {
  return hmac(`${email}:${otp}`, getOtpSecret());
}

export function expiresAtFromNow(): Date {
  return new Date(Date.now() + OTP_TTL_MS);
}
