import crypto from "crypto";
import type { NextRequest, NextResponse } from "next/server";
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/lib/auth/constants";
import { base64UrlJson, hmac, parseBase64UrlJson, randomToken, timingSafeEqual } from "@/lib/auth/crypto";
import { AuthError } from "@/lib/auth/session";
import { DEMO_CREDENTIALS, DEMO_EMAIL, isDummyAuthEnabled } from "./demo";
import { normalizeName, normalizeProfileImage } from "./validation";

export { isDummyAuthEnabled };

const DUMMY_TTL_SECONDS = 60 * 60 * 24 * 7;

interface DummyPayload {
  id: string;
  name: string;
  email: string;
  mobileNumber?: string;
  dateOfBirth?: string;
  profileImage?: string;
  preferredLanguage: "ta" | "en";
  role: "user";
  createdAt: number;
  iat: number;
  exp: number;
}

export function hasValidDummyCsrf(request: NextRequest): boolean {
  const headerToken = request.headers.get("x-csrf-token") || "";
  const cookieToken = request.cookies.get(CSRF_COOKIE_NAME)?.value || "";
  return Boolean(headerToken && cookieToken && headerToken === cookieToken);
}

function secureCookie(request?: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return true;
  return request?.nextUrl.protocol === "https:";
}

function dummyUserId(email: string): string {
  return `dummy-${crypto.createHash("sha256").update(email).digest("hex").slice(0, 18)}`;
}

// Public on purpose: a cookie signed with this key can only ever be the public demo reader
// (getDummyAuthUser accepts nothing else), so the demo works without AUTH_SECRET or Postgres.
const PUBLIC_DEMO_COOKIE_KEY = "kural-public-demo-cookie";

function dummySecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET;
  // Derived key: never the raw AUTH_SECRET that signs reader JWTs and CSRF hashes.
  return hmac("kural-dummy-session-v1", secret && secret.length >= 32 ? secret : PUBLIC_DEMO_COOKIE_KEY);
}

function signDummyPayload(payload: DummyPayload): string {
  const body = base64UrlJson(payload);
  const signature = hmac(body, dummySecret());
  return `${body}.${signature}`;
}

function verifyDummyToken(token: string): DummyPayload | null {
  const [body, signature] = token.split(".");
  if (!body || !signature || !timingSafeEqual(signature, hmac(body, dummySecret()))) return null;
  const payload = parseBase64UrlJson<DummyPayload>(body);
  // `!(exp > now)` also rejects a missing or non-numeric exp (NaN).
  if (!payload || !payload.email || !payload.id || !(Number(payload.exp) * 1000 > Date.now())) return null;
  return payload;
}

export function createDummyUser(
  email: string,
  name: string,
  preferredLanguage: "ta" | "en",
  createdAt = Date.now(),
  mobileNumber = "",
  dateOfBirth = "",
  profileImage = "",
) {
  const safeName = name.trim() || email.split("@")[0] || "Demo User";
  return {
    id: dummyUserId(email),
    username: safeName,
    name: safeName,
    email,
    mobileNumber,
    dateOfBirth,
    hasPassword: false,
    profileImage,
    language: preferredLanguage,
    role: "user",
    emailVerified: true,
    createdAt,
  };
}

export function setDummyAuthCookies(
  response: NextResponse,
  user: ReturnType<typeof createDummyUser>,
  request?: NextRequest,
): void {
  const now = Math.floor(Date.now() / 1000);
  const token = signDummyPayload({
    id: user.id,
    name: user.name,
    email: user.email,
    mobileNumber: user.mobileNumber,
    dateOfBirth: user.dateOfBirth,
    profileImage: user.profileImage,
    preferredLanguage: user.language,
    role: "user",
    createdAt: user.createdAt,
    iat: now,
    exp: now + DUMMY_TTL_SECONDS,
  });
  const csrfToken = randomToken(24);
  const cookieOptions = {
    path: "/",
    maxAge: DUMMY_TTL_SECONDS,
    sameSite: "lax" as const,
    secure: secureCookie(request),
  };

  response.cookies.set(SESSION_COOKIE_NAME, token, {
    ...cookieOptions,
    httpOnly: true,
  });
  response.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
    ...cookieOptions,
    httpOnly: false,
  });
}

export function getDummyAuthUser(request: NextRequest) {
  if (!isDummyAuthEnabled()) return null;
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value || "";
  const payload = token ? verifyDummyToken(token) : null;
  if (payload?.email !== DEMO_EMAIL || payload.mobileNumber !== DEMO_CREDENTIALS.mobileNumber) return null;
  // The signing key may be public, so every field a forger controls is pinned or normalized:
  // the result can only ever be the public demo reader with a bounded name and image.
  const createdAt = Number(payload.createdAt);
  return createDummyUser(
    DEMO_EMAIL,
    normalizeName(payload.name, DEMO_EMAIL),
    payload.preferredLanguage === "en" ? "en" : "ta",
    Number.isFinite(createdAt) && createdAt > 0 ? Math.min(createdAt, Date.now()) : Date.now(),
    DEMO_CREDENTIALS.mobileNumber,
    "",
    normalizeProfileImage(payload.profileImage),
  );
}

export function authenticateDummyRequest(request: NextRequest, options: { requireCsrf?: boolean } = {}) {
  const user = getDummyAuthUser(request);
  if (!user) throw new AuthError("Not authenticated");
  if (options.requireCsrf && !hasValidDummyCsrf(request)) {
    throw new AuthError("CSRF validation failed", 403);
  }
  return user;
}
