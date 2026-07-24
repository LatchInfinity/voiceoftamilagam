import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { getRequestIp } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { expiresAtFromNow, generateOtp, hashOtp } from "@/lib/auth/otp";
import { sendEmailOtp } from "@/lib/auth/email";
import { isValidEmail, normalizeEmail } from "@/lib/auth/validation";
import { isDummyAuthEnabled } from "@/lib/auth/dummy-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const body = await request.json().catch(() => ({})) as { email?: unknown };
    const email = normalizeEmail(body.email);
    if (!isValidEmail(email)) {
      return NextResponse.json({ success: false, error: "Invalid email address" }, { status: 400, headers: noStoreHeaders() });
    }

    if (!isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        return NextResponse.json({
          success: true,
          dummy: true,
          message: "Dummy auth enabled. Enter any 6-digit code.",
        }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const ip = getRequestIp(request);
    if (!checkRateLimit(`otp-ip:${ip}`, 10, 15 * 60 * 1000) || !checkRateLimit(`otp-email:${email}`, 4, 15 * 60 * 1000)) {
      return NextResponse.json({ success: false, error: "Too many OTP requests. Please try again later." }, { status: 429, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({ where: { email }, select: { blocked: true } });
    if (existing?.blocked) {
      return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
    }

    const otp = generateOtp();
    await prisma.emailOtp.create({
      data: {
        email,
        otpHash: hashOtp(email, otp),
        expiresAt: expiresAtFromNow(),
      },
    });

    await sendEmailOtp(email, otp);

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to send OTP");
  }
}
