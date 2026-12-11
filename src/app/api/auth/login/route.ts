import { NextRequest, NextResponse } from "next/server";
import type { User } from "@prisma/client";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { AuthError, createAuthSession, getRequestIp, setAuthCookies } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { DEMO_CREDENTIALS, DEMO_EMAIL, isDummyAuthEnabled } from "@/lib/auth/demo";
import { createDummyUser, setDummyAuthCookies } from "@/lib/auth/dummy-session";
import { findMobileAccount } from "@/lib/auth/mobile-account";
import {
  emailValidationError,
  isLanguagePreference,
  mobileNumberValidationError,
  normalizeEmail,
  normalizeMobileNumber,
} from "@/lib/auth/validation";
import { verifyPassword } from "@/lib/auth/password";
import { toPublicUser } from "@/lib/auth/user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface LoginBody {
  email?: unknown;
  mobileNumber?: unknown;
  password?: unknown;
  rememberMe?: unknown;
  preferredLanguage?: unknown;
}

function tooManyAttempts() {
  return NextResponse.json(
    { success: false, error: "Too many login attempts. Please try again later." },
    { status: 429, headers: noStoreHeaders() },
  );
}

/** Demo edition: the public demo reader signs in with the demo number and password; no database. */
function signInDemoReader(request: NextRequest, body: LoginBody, password: string) {
  if (!checkRateLimit(`demo-login:${getRequestIp(request)}`, 60, 15 * 60 * 1000)) return tooManyAttempts();
  if (normalizeMobileNumber(body.mobileNumber) !== DEMO_CREDENTIALS.mobileNumber || password !== DEMO_CREDENTIALS.password) {
    throw new AuthError("Invalid demo credentials", 401);
  }
  const language = isLanguagePreference(body.preferredLanguage) ? body.preferredLanguage : "ta";
  const user = createDummyUser(DEMO_EMAIL, "Demo Reader", language, Date.now(), DEMO_CREDENTIALS.mobileNumber);
  const response = NextResponse.json({ success: true, dummy: true, user }, { headers: noStoreHeaders() });
  setDummyAuthCookies(response, user, request);
  return response;
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const body = await request.json().catch(() => ({})) as LoginBody;
    const password = typeof body.password === "string" ? body.password : "";
    const rememberMe = body.rememberMe === true;
    // Readers sign in with their mobile number; the email form remains for older email accounts.
    const byMobile = typeof body.mobileNumber === "string";

    if (isDummyAuthEnabled()) {
      if (!byMobile) {
        return NextResponse.json({ success: false, error: "Use the demo mobile number" }, { status: 400, headers: noStoreHeaders() });
      }
      return signInDemoReader(request, body, password);
    }

    const mobileNumber = byMobile ? normalizeMobileNumber(body.mobileNumber) : "";
    const email = byMobile ? "" : normalizeEmail(body.email);
    const identityError = byMobile ? mobileNumberValidationError(mobileNumber) : emailValidationError(email);
    if (identityError || !password) {
      return NextResponse.json(
        { success: false, error: identityError || "Password is required" },
        { status: 400, headers: noStoreHeaders() },
      );
    }

    const ip = getRequestIp(request);
    const identityLimitKey = byMobile ? `login-mobile:${mobileNumber}` : `login-email:${email}`;
    if (!checkRateLimit(`login-ip:${ip}`, 20, 15 * 60 * 1000) || !checkRateLimit(identityLimitKey, 8, 15 * 60 * 1000)) {
      return tooManyAttempts();
    }

    if (!isPrismaConfigured()) {
      return NextResponse.json(
        { success: false, error: "PostgreSQL is not configured" },
        { status: 503, headers: noStoreHeaders() },
      );
    }

    const prisma = getPrisma();
    const user: User | null = byMobile
      ? await findMobileAccount(prisma, mobileNumber)
      : await prisma.user.findUnique({ where: { email } });
    const invalidCredentials = byMobile ? "Invalid mobile number or password." : "Invalid email or password.";
    // A mobile row stays unverified when its signup code was never entered: no account yet.
    if (!user || (byMobile && !user.emailVerified)) {
      return NextResponse.json({ success: false, error: invalidCredentials }, { status: 401, headers: noStoreHeaders() });
    }
    // Accounts made before signup asked for a password set one with a WhatsApp code (Forgot password).
    if (!user.passwordHash) {
      return NextResponse.json(
        { success: false, error: byMobile ? "This account has no password yet. Use Forgot password to set one." : invalidCredentials },
        { status: byMobile ? 403 : 401, headers: noStoreHeaders() },
      );
    }
    if (!verifyPassword(password, user.passwordHash)) {
      return NextResponse.json({ success: false, error: invalidCredentials }, { status: 401, headers: noStoreHeaders() });
    }
    if (!user.emailVerified) {
      return NextResponse.json(
        { success: false, error: "Please verify your email before logging in." },
        { status: 403, headers: noStoreHeaders() },
      );
    }
    if (user.blocked) {
      return NextResponse.json({ success: false, error: "Account is blocked" }, { status: 403, headers: noStoreHeaders() });
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: { lastLogin: new Date() },
    });
    const session = await createAuthSession(prisma, updatedUser, request, { rememberMe });
    const response = NextResponse.json({ success: true, user: toPublicUser(updatedUser) }, { headers: noStoreHeaders() });
    setAuthCookies(response, session.token, session.csrfToken, request, { rememberMe });
    return response;
  } catch (error: unknown) {
    return jsonError(error, "Unable to login");
  }
}
