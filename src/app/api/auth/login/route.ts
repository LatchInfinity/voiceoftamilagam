import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { createAuthSession, getRequestIp, setAuthCookies } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { createDummyUser, isDummyAuthEnabled, setDummyAuthCookies } from "@/lib/auth/dummy-session";
import { emailValidationError, normalizeEmail } from "@/lib/auth/validation";
import { verifyPassword } from "@/lib/auth/password";
import { toPublicUser } from "@/lib/auth/user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const body = await request.json().catch(() => ({})) as {
      email?: unknown;
      password?: unknown;
      rememberMe?: unknown;
      preferredLanguage?: unknown;
    };

    const email = normalizeEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    const rememberMe = body.rememberMe === true;
    const preferredLanguage = body.preferredLanguage === "en" ? "en" : "ta";
    const emailError = emailValidationError(email);
    if (emailError || !password) {
      return NextResponse.json(
        { success: false, error: emailError || "Password is required" },
        { status: 400, headers: noStoreHeaders() },
      );
    }

    const ip = getRequestIp(request);
    if (!checkRateLimit(`login-ip:${ip}`, 20, 15 * 60 * 1000) || !checkRateLimit(`login-email:${email}`, 8, 15 * 60 * 1000)) {
      return NextResponse.json(
        { success: false, error: "Too many login attempts. Please try again later." },
        { status: 429, headers: noStoreHeaders() },
      );
    }

    if (!isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        const user = createDummyUser(email, email.split("@")[0] || "Demo User", preferredLanguage, Date.now());
        const response = NextResponse.json({ success: true, dummy: true, user }, { headers: noStoreHeaders() });
        setDummyAuthCookies(response, user, request);
        return response;
      }
      return NextResponse.json(
        { success: false, error: "PostgreSQL is not configured" },
        { status: 503, headers: noStoreHeaders() },
      );
    }

    const prisma = getPrisma();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password." },
        { status: 401, headers: noStoreHeaders() },
      );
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
