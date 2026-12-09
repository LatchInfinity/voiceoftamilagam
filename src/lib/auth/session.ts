import crypto from "crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { PrismaClient, User, UserSession } from "@prisma/client";
import { base64UrlJson, hmac, parseBase64UrlJson, randomToken, sha256, timingSafeEqual } from "@/lib/auth/crypto";
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from "@/lib/auth/constants";

import { DEMO_READER_ID, isDummyAuthEnabled } from "./demo";

const SESSION_TTL_SECONDS = 60 * 60 * 24;
const REMEMBER_SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

interface JwtPayload {
  sub: string;
  role: string;
  sid: string;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest {
  user: User;
  session: UserSession;
  payload: JwtPayload;
}

export class AuthError extends Error {
  status: number;

  constructor(message: string, status = 401) {
    super(message);
    this.name = "AuthError";
    this.status = status;
  }
}

export function getAuthSecret(): string {
  const secret = process.env.AUTH_SECRET || process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be at least 32 characters in production");
  }
  return "kural-dev-auth-secret-change-before-production";
}

function signJwt(payload: JwtPayload): string {
  const header = base64UrlJson({ alg: "HS256", typ: "JWT" });
  const body = base64UrlJson(payload);
  const signature = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`${header}.${body}`)
    .digest("base64url");
  return `${header}.${body}.${signature}`;
}

function verifyJwt(token: string): JwtPayload | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts;
  const expected = crypto
    .createHmac("sha256", getAuthSecret())
    .update(`${header}.${body}`)
    .digest("base64url");
  if (!timingSafeEqual(signature, expected)) return null;

  const payload = parseBase64UrlJson<JwtPayload>(body);
  if (!payload || !payload.sub || !payload.sid || !payload.exp) return null;
  if (payload.exp * 1000 <= Date.now()) return null;
  return payload;
}

function secureCookie(request?: NextRequest): boolean {
  if (process.env.NODE_ENV === "production") return true;
  return request?.nextUrl.protocol === "https:";
}

export function getRequestIp(request: NextRequest): string {
  // Platform headers are only trusted on the platform that sets (and overwrites) them;
  // elsewhere a client could send them itself.
  const platformIp = process.env.VERCEL
    ? request.headers.get("x-vercel-forwarded-for")
    : process.env.RENDER
      ? request.headers.get("cf-connecting-ip") || request.headers.get("true-client-ip")
      : null;
  const fromPlatform = platformIp?.split(",")[0]?.trim();
  if (fromPlatform) return fromPlatform;

  // The leftmost X-Forwarded-For entry is whatever the client sent. Proxies append the
  // address they saw, so trust the entry added by the nearest trusted proxy, counted
  // from the right (TRUSTED_PROXY_HOPS, default 1).
  const hops = Math.max(1, Math.floor(Number(process.env.TRUSTED_PROXY_HOPS)) || 1);
  const parts = (request.headers.get("x-forwarded-for") || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return parts[parts.length - hops] || parts[0] || request.headers.get("x-real-ip") || "local";
}

export function setAuthCookies(
  response: NextResponse,
  token: string,
  csrfToken: string,
  request?: NextRequest,
  options: { rememberMe?: boolean } = {},
): void {
  const maxAge = options.rememberMe ? REMEMBER_SESSION_TTL_SECONDS : SESSION_TTL_SECONDS;
  const cookieOptions = {
    path: "/",
    maxAge,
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

export function clearAuthCookies(response: NextResponse, request?: NextRequest): void {
  const cookieOptions = {
    path: "/",
    maxAge: 0,
    sameSite: "lax" as const,
    secure: secureCookie(request),
  };
  response.cookies.set(SESSION_COOKIE_NAME, "", { ...cookieOptions, httpOnly: true });
  response.cookies.set(CSRF_COOKIE_NAME, "", { ...cookieOptions, httpOnly: false });
}

export async function createAuthSession(
  prisma: PrismaClient,
  user: Pick<User, "id" | "role">,
  request: NextRequest,
  options: { rememberMe?: boolean } = {},
): Promise<{ token: string; csrfToken: string; expiresAt: Date }> {
  const now = Date.now();
  const ttlMs = (options.rememberMe ? REMEMBER_SESSION_TTL_SECONDS : SESSION_TTL_SECONDS) * 1000;
  const expiresAt = new Date(now + ttlMs);
  const sessionId = randomToken(18);
  const csrfToken = randomToken(24);
  const payload: JwtPayload = {
    sub: user.id,
    role: user.role,
    sid: sessionId,
    iat: Math.floor(now / 1000),
    exp: Math.floor(expiresAt.getTime() / 1000),
  };
  const token = signJwt(payload);

  await prisma.userSession.create({
    data: {
      id: sessionId,
      userId: user.id,
      tokenHash: sha256(token),
      csrfHash: hmac(csrfToken, getAuthSecret()),
      expiresAt,
      userAgent: request.headers.get("user-agent")?.slice(0, 300) || null,
      ipHash: hmac(getRequestIp(request), getAuthSecret()),
    },
  });

  return { token, csrfToken, expiresAt };
}

export async function authenticateRequest(
  prisma: PrismaClient,
  request: NextRequest,
  options: { requireCsrf?: boolean } = {},
): Promise<AuthenticatedRequest> {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value || "";
  if (!token) throw new AuthError("Not authenticated");

  const payload = verifyJwt(token);
  // Only real reader accounts authenticate here. Demo mode uses the cookie-only session
  // (dummy-session.ts), so a JWT is never valid then, nor the retired shared demo row.
  if (!payload || payload.sub === DEMO_READER_ID || isDummyAuthEnabled()) throw new AuthError("Invalid session");

  const session = await prisma.userSession.findUnique({ where: { id: payload.sid } });
  if (!session || session.revokedAt || session.expiresAt <= new Date()) {
    throw new AuthError("Session expired");
  }
  if (session.userId !== payload.sub || session.tokenHash !== sha256(token)) {
    throw new AuthError("Invalid session");
  }

  if (options.requireCsrf) {
    const headerToken = request.headers.get("x-csrf-token") || "";
    const cookieToken = request.cookies.get(CSRF_COOKIE_NAME)?.value || "";
    if (!headerToken || !cookieToken || headerToken !== cookieToken) {
      throw new AuthError("CSRF validation failed", 403);
    }
    const expectedHash = hmac(headerToken, getAuthSecret());
    if (!timingSafeEqual(expectedHash, session.csrfHash)) {
      throw new AuthError("CSRF validation failed", 403);
    }
  }

  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user || !user.emailVerified) throw new AuthError("User not found");
  if (user.id === DEMO_READER_ID && user.role !== "USER") throw new AuthError("Demo account unavailable", 403);
  if (user.blocked) throw new AuthError("Account is blocked", 403);

  void prisma.userSession.update({
    where: { id: session.id },
    data: { lastSeenAt: new Date() },
  }).catch(() => {});

  return { user, session, payload };
}

export async function revokeSession(prisma: PrismaClient, sessionId: string): Promise<void> {
  await prisma.userSession.updateMany({
    where: { id: sessionId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
