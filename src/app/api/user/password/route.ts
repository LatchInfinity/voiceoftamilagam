import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { AuthError, authenticateRequest } from "@/lib/auth/session";
import { DEMO_READER_ID } from "@/lib/auth/demo";
import { authenticateDummyRequest, isDummyAuthEnabled } from "@/lib/auth/dummy-session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { passwordValidationError } from "@/lib/auth/validation";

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

    const passwordError = passwordValidationError(newPassword);
    if (passwordError) {
      return NextResponse.json(
        { success: false, error: passwordError },
        { status: 400, headers: noStoreHeaders() },
      );
    }

    if (isDummyAuthEnabled() || !isPrismaConfigured()) {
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
    if (auth.user.id === DEMO_READER_ID) throw new AuthError("Demo profile is read-only", 403);
    if (auth.user.passwordHash && !verifyPassword(currentPassword, auth.user.passwordHash)) {
      return NextResponse.json(
        { success: false, error: "Current password is incorrect" },
        { status: 400, headers: noStoreHeaders() },
      );
    }

    // Keep the current session but sign out every other one, as reset-password does.
    await prisma.$transaction([
      prisma.user.update({
        where: { id: auth.user.id },
        data: { passwordHash: hashPassword(newPassword) },
      }),
      prisma.userSession.updateMany({
        where: { userId: auth.user.id, revokedAt: null, id: { not: auth.session.id } },
        data: { revokedAt: new Date() },
      }),
    ]);

    return NextResponse.json({ success: true }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to change password");
  }
}
