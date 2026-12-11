import { verifyPhoneNumber } from "@/lib/auth/mobile-otp";
import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { getRequestIp } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import {
  type AuthOtpPurpose,
  expiresAtFromNow,
  generateOtp,
  hashOtp,
  MAX_OTP_REQUESTS_PER_WINDOW,
  OTP_REQUEST_WINDOW_MS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
} from "@/lib/auth/otp";
import { sendEmailOtp } from "@/lib/auth/email";
import {
  emailValidationError,
  mobileNumberToAuthEmail,
  mobileNumberValidationError,
  normalizeEmail,
  normalizeMobileNumber,
} from "@/lib/auth/validation";
import { isDemoOtpRequest, isDummyAuthEnabled } from "@/lib/auth/demo";
import { findMobileAccount } from "@/lib/auth/mobile-account";
import { parseMobileSignupFields, parseSignupFields } from "@/lib/auth/signup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RequestOtpBody = {
  email?: unknown;
  purpose?: unknown;
  intent?: unknown;
  name?: unknown;
  mobileNumber?: unknown;
  dateOfBirth?: unknown;
  password?: unknown;
  confirmPassword?: unknown;
  preferredLanguage?: unknown;
};

function getPurpose(body: RequestOtpBody): AuthOtpPurpose {
  const value = body.purpose || body.intent;
  if (value === "signup" || value === "SIGNUP") return "SIGNUP";
  if (value === "password-reset" || value === "reset" || value === "PASSWORD_RESET") return "PASSWORD_RESET";
  return "LOGIN";
}

function emailPurpose(purpose: AuthOtpPurpose): "signup" | "login" | "reset" {
  if (purpose === "SIGNUP") return "signup";
  if (purpose === "PASSWORD_RESET") return "reset";
  return "login";
}

function isMobileOtpRequest(body: RequestOtpBody): boolean {
  return typeof body.mobileNumber === "string" || !body.email;
}

/**
 * Mobile accounts get a WhatsApp code only to verify the number when signing up, and to set a new
 * password (Forgot password, or an older account that was created without one). Signing in is
 * mobile number and password, through /api/auth/login.
 */
async function requestMobileOtp(request: NextRequest, body: RequestOtpBody, purpose: AuthOtpPurpose) {
  if (purpose === "LOGIN") {
    return NextResponse.json(
      { success: false, error: "Sign in with your mobile number and password" },
      { status: 400, headers: noStoreHeaders() },
    );
  }

  const mobileNumber = normalizeMobileNumber(body.mobileNumber);
  const mobileError = mobileNumberValidationError(mobileNumber);
  if (mobileError) {
    return NextResponse.json({ success: false, error: mobileError }, { status: 400, headers: noStoreHeaders() });
  }

  if (purpose === "SIGNUP") {
    const parsed = parseMobileSignupFields(body);
    if (!parsed.fields) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400, headers: noStoreHeaders() });
    }
  }

  const ip = getRequestIp(request);
  if (
    !checkRateLimit(`mobile-otp-ip:${ip}`, 10, OTP_REQUEST_WINDOW_MS)
    || !checkRateLimit(`mobile-otp:${purpose}:${mobileNumber}`, MAX_OTP_REQUESTS_PER_WINDOW, OTP_REQUEST_WINDOW_MS)
  ) {
    return NextResponse.json(
      { success: false, error: "Too many OTP requests. Please try again later.", retryAfterSeconds: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000) },
      { status: 429, headers: noStoreHeaders() },
    );
  }

  if (!isPrismaConfigured()) {
    return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
  }

  const prisma = getPrisma();
  const authEmail = mobileNumberToAuthEmail(mobileNumber);
  const existing = purpose === "PASSWORD_RESET"
    ? await findMobileAccount(prisma, mobileNumber)
    : await prisma.user.findFirst({
      where: { OR: [{ mobileNumber }, { email: authEmail }] },
      select: { blocked: true, emailVerified: true },
    });

  if (purpose === "SIGNUP" && existing?.emailVerified) {
    return NextResponse.json({ success: false, error: "Mobile number already registered" }, { status: 409, headers: noStoreHeaders() });
  }
  if (purpose === "PASSWORD_RESET" && (!existing || !existing.emailVerified)) {
    return NextResponse.json({ success: false, error: "No account found with this mobile number" }, { status: 404, headers: noStoreHeaders() });
  }
  if (existing?.blocked) {
    return NextResponse.json({ success: false, error: "Account is blocked" }, { status: 403, headers: noStoreHeaders() });
  }

  await verifyPhoneNumber(mobileNumber);
  return NextResponse.json({ success: true, resendCooldownSeconds: OTP_RESEND_COOLDOWN_MS / 1000 }, { headers: noStoreHeaders() });
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const body = await request.json().catch(() => ({})) as RequestOtpBody;
    const purpose = getPurpose(body);
    if (isDummyAuthEnabled()) {
      if (!isDemoOtpRequest(purpose, body.mobileNumber)) {
        return NextResponse.json({ success: false, error: "Use the demo mobile number" }, { status: 400, headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: true, dummy: true }, { headers: noStoreHeaders() });
    }
    if (isMobileOtpRequest(body)) {
      return await requestMobileOtp(request, body, purpose);
    }

    const email = normalizeEmail(body.email);
    const emailError = emailValidationError(email);
    if (emailError) {
      return NextResponse.json({ success: false, error: emailError }, { status: 400, headers: noStoreHeaders() });
    }

    if (purpose === "SIGNUP") {
      const parsed = parseSignupFields(body);
      if (!parsed.fields) {
        return NextResponse.json({ success: false, error: parsed.error }, { status: 400, headers: noStoreHeaders() });
      }
    }

    if (!isPrismaConfigured()) {
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const ip = getRequestIp(request);
    if (
      !checkRateLimit(`otp-ip:${ip}`, 10, OTP_REQUEST_WINDOW_MS)
      || !checkRateLimit(`otp-email:${purpose}:${email}`, MAX_OTP_REQUESTS_PER_WINDOW, OTP_REQUEST_WINDOW_MS)
    ) {
      return NextResponse.json(
        { success: false, error: "Too many OTP requests. Please try again later.", retryAfterSeconds: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000) },
        { status: 429, headers: noStoreHeaders() },
      );
    }

    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { email },
      select: { blocked: true, emailVerified: true, passwordHash: true },
    });

    if (purpose === "SIGNUP" && existing?.emailVerified) {
      return NextResponse.json({ success: false, error: "Email already registered" }, { status: 409, headers: noStoreHeaders() });
    }
    if ((purpose === "LOGIN" || purpose === "PASSWORD_RESET") && (!existing || !existing.emailVerified || !existing.passwordHash)) {
      return NextResponse.json({ success: false, error: "No account found with this email" }, { status: 404, headers: noStoreHeaders() });
    }
    if (existing?.blocked) {
      return NextResponse.json({ success: false, error: "Account is blocked" }, { status: 403, headers: noStoreHeaders() });
    }

    const windowStart = new Date(Date.now() - OTP_REQUEST_WINDOW_MS);
    const [recentCount, latestOtp] = await Promise.all([
      prisma.emailOtp.count({
        where: {
          email,
          purpose,
          createdAt: { gte: windowStart },
        },
      }),
      prisma.emailOtp.findFirst({
        where: { email, purpose },
        orderBy: { createdAt: "desc" },
        select: { createdAt: true },
      }),
    ]);

    const latestAgeMs = latestOtp ? Date.now() - latestOtp.createdAt.getTime() : Number.POSITIVE_INFINITY;
    if (latestAgeMs < OTP_RESEND_COOLDOWN_MS) {
      return NextResponse.json(
        {
          success: false,
          error: "Please wait before requesting another OTP.",
          retryAfterSeconds: Math.ceil((OTP_RESEND_COOLDOWN_MS - latestAgeMs) / 1000),
        },
        { status: 429, headers: noStoreHeaders() },
      );
    }
    if (recentCount >= MAX_OTP_REQUESTS_PER_WINDOW) {
      return NextResponse.json(
        { success: false, error: "Too many OTP requests. Please try again later." },
        { status: 429, headers: noStoreHeaders() },
      );
    }

    const otp = generateOtp();
    const record = await prisma.emailOtp.create({
      data: {
        email,
        otpHash: hashOtp(email, otp),
        purpose,
        expiresAt: expiresAtFromNow(),
      },
    });

    try {
      await sendEmailOtp(email, otp, emailPurpose(purpose));
    } catch (error) {
      await prisma.emailOtp.updateMany({
        where: { id: record.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      throw error;
    }

    return NextResponse.json(
      {
        success: true,
        resendCooldownSeconds: Math.ceil(OTP_RESEND_COOLDOWN_MS / 1000),
        expiresInSeconds: Math.ceil(OTP_TTL_MS / 1000),
        remainingResends: Math.max(0, MAX_OTP_REQUESTS_PER_WINDOW - recentCount - 1),
      },
      { headers: noStoreHeaders() },
    );
  } catch (error: unknown) {
    return jsonError(error, "Unable to send OTP");
  }
}
