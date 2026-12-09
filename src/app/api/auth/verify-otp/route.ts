import { verifyPhoneNumber } from "@/lib/auth/mobile-otp";
import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { AuthError, getRequestIp, createAuthSession, setAuthCookies } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { type AuthOtpPurpose, hashOtp, MAX_OTP_ATTEMPTS } from "@/lib/auth/otp";
import { timingSafeEqual } from "@/lib/auth/crypto";
import {
  isLanguagePreference,
  isValidEmail,
  isValidOtp,
  mobileNumberToAuthEmail,
  mobileNumberValidationError,
  normalizeEmail,
  normalizeMobileNumber,
  normalizeName,
} from "@/lib/auth/validation";
import { toPublicUser } from "@/lib/auth/user";
import { createDummyUser, setDummyAuthCookies } from "@/lib/auth/dummy-session";
import { DEMO_CREDENTIALS, DEMO_EMAIL, DEMO_READER_ID, isDummyAuthEnabled } from "@/lib/auth/demo";
import { parseMobileSignupFields, parseSignupFields } from "@/lib/auth/signup";
import { hashPassword } from "@/lib/auth/password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type VerifyOtpBody = {
  email?: unknown;
  otp?: unknown;
  name?: unknown;
  mobileNumber?: unknown;
  dateOfBirth?: unknown;
  password?: unknown;
  confirmPassword?: unknown;
  intent?: unknown;
  purpose?: unknown;
  preferredLanguage?: unknown;
};

function getPurpose(body: VerifyOtpBody): AuthOtpPurpose {
  const value = body.purpose || body.intent;
  if (value === "signup" || value === "SIGNUP") return "SIGNUP";
  if (value === "password-reset" || value === "reset" || value === "PASSWORD_RESET") return "PASSWORD_RESET";
  return "LOGIN";
}

function isMobileOtpRequest(body: VerifyOtpBody): boolean {
  return typeof body.mobileNumber === "string" || !body.email;
}

async function verifyMobileOtp(request: NextRequest, body: VerifyOtpBody, purpose: AuthOtpPurpose, otp: string) {
  const mobileNumber = normalizeMobileNumber(body.mobileNumber);
  const mobileError = mobileNumberValidationError(mobileNumber);
  if (mobileError || !isValidOtp(otp)) {
    return NextResponse.json({ success: false, error: mobileError || "Invalid verification code" }, { status: 400, headers: noStoreHeaders() });
  }

  if (purpose === "PASSWORD_RESET") {
    return NextResponse.json(
      { success: false, error: "Password reset is not available for mobile OTP." },
      { status: 400, headers: noStoreHeaders() },
    );
  }

  const preferredLanguage = isLanguagePreference(body.preferredLanguage) ? body.preferredLanguage : "ta";
  const signup = purpose === "SIGNUP" ? parseMobileSignupFields(body) : { fields: null, error: "" };
  if (purpose === "SIGNUP" && !signup.fields) {
    return NextResponse.json({ success: false, error: signup.error }, { status: 400, headers: noStoreHeaders() });
  }

  const authEmail = mobileNumberToAuthEmail(mobileNumber);
  if (!isPrismaConfigured()) {
    return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
  }

  const ip = getRequestIp(request);
  if (!checkRateLimit(`mobile-otp-verify-ip:${ip}`, 20, 15 * 60 * 1000) || !checkRateLimit(`mobile-otp-verify:${mobileNumber}`, 8, 15 * 60 * 1000)) {
    return NextResponse.json({ success: false, error: "Too many verification attempts. Please try again later." }, { status: 429, headers: noStoreHeaders() });
  }

  const prisma = getPrisma();
  const existingUser = await prisma.user.findFirst({
    where: { OR: [{ mobileNumber }, { email: authEmail }] },
  });

  if (purpose === "SIGNUP" && existingUser?.emailVerified) {
    return NextResponse.json({ success: false, error: "Mobile number already registered" }, { status: 409, headers: noStoreHeaders() });
  }
  if (purpose === "LOGIN" && (!existingUser || !existingUser.emailVerified)) {
    return NextResponse.json({ success: false, error: "No account found with this mobile number" }, { status: 404, headers: noStoreHeaders() });
  }
  if (existingUser?.blocked) {
    return NextResponse.json({ success: false, error: "Account is blocked" }, { status: 403, headers: noStoreHeaders() });
  }

  await verifyPhoneNumber(mobileNumber, otp);
  const now = new Date();
  const user = await prisma.$transaction(async (tx) => {
    if (purpose === "SIGNUP" && signup.fields) {
      const data = {
        email: authEmail,
        name: signup.fields.name,
        mobileNumber,
        preferredLanguage: signup.fields.preferredLanguage,
        emailVerified: true,
        lastLogin: now,
      };

      if (existingUser) {
        return tx.user.update({
          where: { id: existingUser.id },
          data,
        });
      }

      return tx.user.create({ data });
    }

    if (!existingUser) throw new AuthError("No account found with this mobile number", 404);
    return tx.user.update({
      where: { id: existingUser.id },
      data: {
        preferredLanguage,
        lastLogin: now,
      },
    });
  });

  const session = await createAuthSession(prisma, user, request);
  const response = NextResponse.json({ success: true, user: toPublicUser(user) }, { headers: noStoreHeaders() });
  setAuthCookies(response, session.token, session.csrfToken, request);
  return response;
}

async function signInDemoReader(request: NextRequest, body: VerifyOtpBody, otp: string) {
  if (getPurpose(body) !== "LOGIN" || normalizeMobileNumber(body.mobileNumber) !== DEMO_CREDENTIALS.mobileNumber || otp !== DEMO_CREDENTIALS.otp) {
    throw new AuthError("Invalid demo credentials", 401);
  }
  if (!checkRateLimit(`demo-login:${getRequestIp(request)}`, 60, 15 * 60 * 1000)) {
    throw new AuthError("Too many login attempts. Please try again later.", 429);
  }
  const language = isLanguagePreference(body.preferredLanguage) ? body.preferredLanguage : "ta";
  if (!isPrismaConfigured()) {
    const user = createDummyUser(DEMO_EMAIL, "Demo Reader", language, Date.now(), DEMO_CREDENTIALS.mobileNumber);
    const response = NextResponse.json({ success: true, dummy: true, user }, { headers: noStoreHeaders() });
    setDummyAuthCookies(response, user, request);
    return response;
  }

  const prisma = getPrisma();
  const user = await prisma.user.upsert({
    where: { id: DEMO_READER_ID },
    create: { id: DEMO_READER_ID, email: DEMO_EMAIL, name: "Demo Reader", preferredLanguage: language, emailVerified: true },
    update: { lastLogin: new Date() },
  });
  if (user.blocked || !user.emailVerified || user.role !== "USER" || user.email !== DEMO_EMAIL) {
    throw new AuthError("Demo account unavailable", 403);
  }
  const session = await createAuthSession(prisma, user, request);
  const response = NextResponse.json({ success: true, dummy: true, user: toPublicUser(user) }, { headers: noStoreHeaders() });
  setAuthCookies(response, session.token, session.csrfToken, request);
  return response;
}

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const body = await request.json().catch(() => ({})) as VerifyOtpBody;
    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    if (isDummyAuthEnabled()) return await signInDemoReader(request, body, otp);
    const purpose = getPurpose(body);
    if (isMobileOtpRequest(body)) {
      return await verifyMobileOtp(request, body, purpose, otp);
    }

    const email = normalizeEmail(body.email);
    if (!isValidEmail(email) || !isValidOtp(otp)) {
      return NextResponse.json({ success: false, error: "Invalid verification code" }, { status: 400, headers: noStoreHeaders() });
    }

    if (purpose === "PASSWORD_RESET") {
      return NextResponse.json(
        { success: false, error: "Use the password reset endpoint for password reset OTPs" },
        { status: 400, headers: noStoreHeaders() },
      );
    }

    const preferredLanguage = isLanguagePreference(body.preferredLanguage) ? body.preferredLanguage : "ta";
    const signup = purpose === "SIGNUP" ? parseSignupFields(body) : { fields: null, error: "" };
    if (purpose === "SIGNUP" && !signup.fields) {
      return NextResponse.json({ success: false, error: signup.error }, { status: 400, headers: noStoreHeaders() });
    }

    if (!isPrismaConfigured()) {
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const ip = getRequestIp(request);
    if (!checkRateLimit(`otp-verify-ip:${ip}`, 20, 15 * 60 * 1000) || !checkRateLimit(`otp-verify-email:${email}`, 8, 15 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: "Too many verification attempts. Please try again later." }, { status: 429, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true, blocked: true, emailVerified: true },
    });

    if (purpose === "SIGNUP" && existingUser?.emailVerified) {
      return NextResponse.json({ success: false, error: "Email already registered" }, { status: 409, headers: noStoreHeaders() });
    }
    if (purpose === "LOGIN" && (!existingUser || !existingUser.emailVerified)) {
      return NextResponse.json({ success: false, error: "No account found with this email" }, { status: 404, headers: noStoreHeaders() });
    }
    if (existingUser?.blocked) {
      return NextResponse.json({ success: false, error: "Account is blocked" }, { status: 403, headers: noStoreHeaders() });
    }

    const record = await prisma.emailOtp.findFirst({
      where: {
        email,
        purpose,
        consumedAt: null,
      },
      orderBy: { createdAt: "desc" },
    });

    if (!record) {
      return NextResponse.json({ success: false, error: "Invalid verification code" }, { status: 400, headers: noStoreHeaders() });
    }
    if (record.expiresAt <= new Date()) {
      return NextResponse.json({ success: false, error: "OTP expired. Please request a new one." }, { status: 400, headers: noStoreHeaders() });
    }
    if (record.attempts >= MAX_OTP_ATTEMPTS) {
      return NextResponse.json({ success: false, error: "Too many verification attempts. Please request a new OTP." }, { status: 429, headers: noStoreHeaders() });
    }

    if (!timingSafeEqual(record.otpHash, hashOtp(email, otp))) {
      await prisma.emailOtp.update({
        where: { id: record.id },
        data: { attempts: { increment: 1 } },
      });
      return NextResponse.json({ success: false, error: "Invalid verification code" }, { status: 400, headers: noStoreHeaders() });
    }

    const now = new Date();
    const signupPasswordHash = signup.fields ? hashPassword(signup.fields.password) : "";
    const user = await prisma.$transaction(async (tx) => {
      const consumed = await tx.emailOtp.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw new AuthError("Invalid verification code", 400);
      }

      if (purpose === "SIGNUP" && signup.fields) {
        return tx.user.upsert({
          where: { email },
          create: {
            email,
            name: signup.fields.name,
            mobileNumber: signup.fields.mobileNumber,
            dateOfBirth: signup.fields.dateOfBirthDate,
            passwordHash: signupPasswordHash,
            preferredLanguage: signup.fields.preferredLanguage,
            emailVerified: true,
            lastLogin: now,
          },
          update: {
            name: signup.fields.name,
            mobileNumber: signup.fields.mobileNumber,
            dateOfBirth: signup.fields.dateOfBirthDate,
            passwordHash: signupPasswordHash,
            preferredLanguage: signup.fields.preferredLanguage,
            emailVerified: true,
            lastLogin: now,
          },
        });
      }

      return tx.user.upsert({
        where: { email },
        create: {
          email,
          name: normalizeName(body.name, email),
          preferredLanguage,
          emailVerified: true,
          lastLogin: now,
        },
        update: {
          emailVerified: true,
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
