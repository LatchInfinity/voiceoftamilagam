import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { AuthError, getRequestIp, createAuthSession, setAuthCookies } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { hashOtp, MAX_OTP_ATTEMPTS } from "@/lib/auth/otp";
import { timingSafeEqual } from "@/lib/auth/crypto";
import {
  isLanguagePreference,
  isValidEmail,
  isValidDateOfBirth,
  isValidMobileNumber,
  isValidOtp,
  normalizeDateOfBirth,
  normalizeEmail,
  normalizeMobileNumber,
  normalizeName,
  parseDateOfBirth,
} from "@/lib/auth/validation";
import { toPublicUser } from "@/lib/auth/user";
import { createDummyUser, isDummyAuthEnabled, setDummyAuthCookies } from "@/lib/auth/dummy-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const body = await request.json().catch(() => ({})) as {
      email?: unknown;
      otp?: unknown;
      name?: unknown;
      mobileNumber?: unknown;
      dateOfBirth?: unknown;
      intent?: unknown;
      preferredLanguage?: unknown;
    };
    const email = normalizeEmail(body.email);
    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    if (!isValidEmail(email) || !isValidOtp(otp)) {
      return NextResponse.json({ success: false, error: "Invalid verification code" }, { status: 400, headers: noStoreHeaders() });
    }

    const preferredLanguage = isLanguagePreference(body.preferredLanguage) ? body.preferredLanguage : "ta";
    const name = normalizeName(body.name, email);
    const mobileNumber = normalizeMobileNumber(body.mobileNumber);
    const dateOfBirth = normalizeDateOfBirth(body.dateOfBirth);
    const dateOfBirthDate = dateOfBirth ? parseDateOfBirth(dateOfBirth) : null;
    const intent = body.intent === "signup" ? "signup" : "signin";
    if (intent === "signup" && !mobileNumber) {
      return NextResponse.json({ success: false, error: "Mobile number is required" }, { status: 400, headers: noStoreHeaders() });
    }
    if (intent === "signup" && !isValidMobileNumber(mobileNumber)) {
      return NextResponse.json({ success: false, error: "Invalid mobile number" }, { status: 400, headers: noStoreHeaders() });
    }
    if (intent === "signup" && dateOfBirth && !isValidDateOfBirth(dateOfBirth)) {
      return NextResponse.json({ success: false, error: "Invalid date of birth" }, { status: 400, headers: noStoreHeaders() });
    }

    if (!isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        const user = createDummyUser(email, name, preferredLanguage, Date.now(), mobileNumber, dateOfBirth);
        const response = NextResponse.json({ success: true, dummy: true, user }, { headers: noStoreHeaders() });
        setDummyAuthCookies(response, user, request);
        return response;
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const ip = getRequestIp(request);
    if (!checkRateLimit(`otp-verify-ip:${ip}`, 20, 15 * 60 * 1000) || !checkRateLimit(`otp-verify-email:${email}`, 8, 15 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: "Too many verification attempts. Please try again later." }, { status: 429, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true, blocked: true },
    });

    if (!existingUser && !mobileNumber) {
      return NextResponse.json({ success: false, error: "Mobile number is required" }, { status: 400, headers: noStoreHeaders() });
    }
    if (!existingUser && !isValidMobileNumber(mobileNumber)) {
      return NextResponse.json({ success: false, error: "Invalid mobile number" }, { status: 400, headers: noStoreHeaders() });
    }
    if (existingUser?.blocked) {
      return NextResponse.json({ success: false, error: "Account is blocked" }, { status: 403, headers: noStoreHeaders() });
    }

    const record = await prisma.emailOtp.findFirst({
      where: {
        email,
        purpose: "LOGIN",
        consumedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });

    if (!record || record.expiresAt <= new Date() || record.attempts >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json({ success: false, error: "Invalid or expired verification code" }, { status: 400, headers: noStoreHeaders() });
    }

    if (!timingSafeEqual(record.otpHash, hashOtp(email, otp))) {
      await prisma.emailOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json({ success: false, error: "Invalid or expired verification code" }, { status: 400, headers: noStoreHeaders() });
    }

    const now = new Date();
    const user = await prisma.$transaction(async (tx) => {
      const consumed = await tx.emailOtp.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw new AuthError("Invalid or expired verification code", 400);
      }

      return tx.user.upsert({
        where: { email },
        create: {
          email,
          name,
          mobileNumber,
          dateOfBirth: dateOfBirthDate,
          preferredLanguage,
          emailVerified: true,
          lastLogin: now,
        },
        update: {
          emailVerified: true,
          ...(isValidMobileNumber(mobileNumber) ? { mobileNumber } : {}),
          ...(dateOfBirthDate ? { dateOfBirth: dateOfBirthDate } : {}),
          preferredLanguage,
          lastLogin: now,
        },
      });
    });

    const session = await createAuthSession(prisma, user, request);
    const response = NextResponse.json({ success: true, user: toPublicUser(user) }, { headers: noStoreHeaders() });
    setAuthCookies(response, session.token, session.csrfToken, request);
    return response;
  } catch (error: unknown) {
    return jsonError(error, "Unable to verify OTP");
  }
}
