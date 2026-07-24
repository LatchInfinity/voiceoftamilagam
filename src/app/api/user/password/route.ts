import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest } from "@/lib/auth/session";
import { authenticateDummyRequest, isDummyAuthEnabled } from "@/lib/auth/dummy-session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { hashPassword, isValidPassword, verifyPassword } from "@/lib/auth/password";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const body = await request.json().catch(() => ({})) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";

    if (!isValidPassword(newPassword)) {
      return NextResponse.json(
        { success: false, error: "Password must be at least 8 characters" },
        { status: 400, headers: noStoreHeaders() },
      );
    }

    if (!isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        authenticateDummyRequest(request, { requireCsrf: true });
        return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
      }
      return NextResponse.json(
        { success: false, error: "PostgreSQL is not configured" },
        { status: 503, headers: noStoreHeaders() },
      );
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request, { requireCsrf: true });
    if (auth.user.passwordHash && !verifyPassword(currentPassword, auth.user.passwordHash)) {
      return NextResponse.json(
        { success: false, error: "Current password is incorrect" },
        { status: 400, headers: noStoreHeaders() },
      );
    }

    await prisma.user.update({
      where: { id: auth.user.id },
      data: { passwordHash: hashPassword(newPassword) },
    });

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to change password");
  }
}
