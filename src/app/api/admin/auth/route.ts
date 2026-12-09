import { NextRequest, NextResponse } from "next/server";
import {
  generateSessionToken,
  getSessionCookieName,
  getSessionDurationMs,
  registerAdmin,
  verifyAdminCredentials,
} from "@/lib/admin-session";
import { requireSameOrigin } from "@/lib/auth/http";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { AuthError, getRequestIp } from "@/lib/auth/session";

const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;

function setAdminSessionCookie(response: NextResponse): NextResponse {
  const token = generateSessionToken();
  response.cookies.set(getSessionCookieName(), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: Math.floor(getSessionDurationMs() / 1000),
    path: "/",
  });
  return response;
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const body = await request.json();
    const { action, email, password, setupToken } = body;
    if ((email !== undefined && typeof email !== "string") || (password !== undefined && typeof password !== "string")) {
      return NextResponse.json({ error: "Email and password required" }, { status: 400 });
    }

    if (action === "signup") {
      if (!email || !password) {
        return NextResponse.json({ error: "Email and password required" }, { status: 400 });
      }
      if (password.length < 8) {
        return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
      }
      const result = await registerAdmin(email, password, setupToken);
      if (!result.success) {
        const status = result.error?.includes("token") || result.error?.includes("required") ? 403 : 409;
        return NextResponse.json({ error: result.error }, { status });
      }
      return setAdminSessionCookie(NextResponse.json({ success: true }));
    }

    if (action === "login") {
      if (!email || !password) {
        return NextResponse.json({ error: "Email and password required" }, { status: 400 });
      }
      const ip = getRequestIp(request);
      const emailKey = email.trim().toLowerCase();
      if (
        !checkRateLimit(`admin-login-ip:${ip}`, 10, ADMIN_LOGIN_WINDOW_MS)
        || !checkRateLimit(`admin-login-email:${emailKey}`, 5, ADMIN_LOGIN_WINDOW_MS)
      ) {
        return NextResponse.json({ error: "Too many attempts. Please try again later." }, { status: 429 });
      }
      if (!await verifyAdminCredentials(email, password)) {
        return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
      }
      return setAdminSessionCookie(NextResponse.json({ success: true }));
    }

    if (action === "logout") {
      const response = NextResponse.json({ success: true });
      response.cookies.delete(getSessionCookieName());
      return response;
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return NextResponse.json({ error: "Request failed" }, { status: 500 });
  }
}
