import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { getRequestIp } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { hashOtp, MAX_OTP_ATTEMPTS } from "@/lib/auth/otp";
import { timingSafeEqual } from "@/lib/auth/crypto";
import { hashPassword } from "@/lib/auth/password";
import {
  emailValidationError,
  isValidOtp,
  normalizeEmail,
  passwordValidationError,
} from "@/lib/auth/validation";
import { isDummyAuthEnabled } from "@/lib/auth/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    if (isDummyAuthEnabled()) return NextResponse.json({ success: false, error: "Use the demo mobile number" }, { status: 400, headers: noStoreHeaders() });
    const body = await request.json().catch(() => ({})) as {
      email?: unknown;
      otp?: unknown;
      password?: unknown;
      confirmPassword?: unknown;
    };

    const email = normalizeEmail(body.email);
    const otp = typeof body.otp === "string" ? body.otp.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const confirmPassword = typeof body.confirmPassword === "string" ? body.confirmPassword : "";
    const emailError = emailValidationError(email);
    if (emailError) {
      return NextResponse.json({ success: false, error: emailError }, { status: 400, headers: noStoreHeaders() });
    }
    if (!isValidOtp(otp)) {
      return NextResponse.json({ success: false, error: "Invalid verification code" }, { status: 400, headers: noStoreHeaders() });
    }
    const passwordError = passwordValidationError(password);
    if (passwordError) {
      return NextResponse.json({ success: false, error: passwordError }, { status: 400, headers: noStoreHeaders() });
    }
    if (!confirmPassword) {
      return NextResponse.json({ success: false, error: "Confirm password is required" }, { status: 400, headers: noStoreHeaders() });
    }
    if (password !== confirmPassword) {
      return NextResponse.json({ success: false, error: "Passwords do not match." }, { status: 400, headers: noStoreHeaders() });
    }

    if (!isPrismaConfigured()) {
      return NextResponse.json(
        { success: false, error: "PostgreSQL is not configured" },
        { status: 503, headers: noStoreHeaders() },
      );
    }

    const ip = getRequestIp(request);
    if (!checkRateLimit(`reset-ip:${ip}`, 20, 15 * 60 * 1000) || !checkRateLimit(`reset-email:${email}`, 8, 15 * 60 * 1000)) {
      return NextResponse.json(
        { success: false, error: "Too many verification attempts. Please try again later." },
        { status: 429, headers: noStoreHeaders() },
      );
    }

    const prisma = getPrisma();
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.emailVerified || user.blocked) {
      return NextResponse.json({ success: false, error: "No account found with this email" }, { status: 404, headers: noStoreHeaders() });
    }

    const record = await prisma.emailOtp.findFirst({
      where: {
        email,
        purpose: "PASSWORD_RESET",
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
    const passwordHash = hashPassword(password);
    await prisma.$transaction(async (tx) => {
      const consumed = await tx.emailOtp.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw new Error("Invalid verification code");
      }
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash },
      });
      await tx.userSession.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to reset password");
  }
}
