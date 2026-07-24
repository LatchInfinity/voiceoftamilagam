import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest, clearAuthCookies, revokeSession } from "@/lib/auth/session";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    const response = NextResponse.json({ success: true }, { headers: noStoreHeaders() });

    if (!isPrismaConfigured()) {
      clearAuthCookies(response, request);
      return response;
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request, { requireCsrf: true });
    await revokeSession(prisma, auth.session.id);
    clearAuthCookies(response, request);
    return response;
  } catch (error: unknown) {
    const response = jsonError(error, "Unable to logout");
    clearAuthCookies(response, request);
    return response;
  }
}
