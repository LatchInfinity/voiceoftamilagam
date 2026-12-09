import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { AuthError, authenticateRequest } from "@/lib/auth/session";
import { DEMO_READER_ID } from "@/lib/auth/demo";
import { jsonError, noStoreHeaders, requireSameOrigin } from "@/lib/auth/http";
import { authenticateDummyRequest, isDummyAuthEnabled, setDummyAuthCookies } from "@/lib/auth/dummy-session";
import { isLanguagePreference, normalizeName, normalizeProfileImage } from "@/lib/auth/validation";
import { toPublicUser } from "@/lib/auth/user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    if (isDummyAuthEnabled() || !isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        const user = authenticateDummyRequest(request);
        return NextResponse.json({ success: true, user }, { headers: noStoreHeaders() });
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }
    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request);
    return NextResponse.json({ success: true, user: toPublicUser(auth.user) }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to load profile");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    requireSameOrigin(request);
    if (isDummyAuthEnabled() || !isPrismaConfigured()) {
      if (isDummyAuthEnabled()) {
        const user = authenticateDummyRequest(request, { requireCsrf: true });
        const body = await request.json().catch(() => ({})) as {
          name?: unknown;
          profileImage?: unknown;
          preferredLanguage?: unknown;
        };
        const updatedUser = { ...user };
        if (typeof body.name === "string") updatedUser.name = normalizeName(body.name, user.email);
        if (typeof body.name === "string") updatedUser.username = updatedUser.name;
        if ("profileImage" in body) updatedUser.profileImage = normalizeProfileImage(body.profileImage);
        if (isLanguagePreference(body.preferredLanguage)) updatedUser.language = body.preferredLanguage;
        const response = NextResponse.json({ success: true, user: updatedUser }, { headers: noStoreHeaders() });
        // Demo mode stores nothing server-side, so the signed session cookie is where these changes persist.
        setDummyAuthCookies(response, updatedUser, request);
        return response;
      }
      return NextResponse.json({ success: false, error: "PostgreSQL is not configured" }, { status: 503, headers: noStoreHeaders() });
    }

    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request, { requireCsrf: true });
    const body = await request.json().catch(() => ({})) as {
      name?: unknown;
      profileImage?: unknown;
      preferredLanguage?: unknown;
    };

    // The demo reader is one row shared by every demo visitor, so its name and picture stay fixed.
    if (auth.user.id === DEMO_READER_ID && (typeof body.name === "string" || "profileImage" in body)) {
      throw new AuthError("Demo profile is read-only", 403);
    }

    const data: { name?: string; profileImage?: string | null; preferredLanguage?: string } = {};
    if (typeof body.name === "string") data.name = normalizeName(body.name, auth.user.email);
    if ("profileImage" in body) data.profileImage = normalizeProfileImage(body.profileImage) || null;
    if (isLanguagePreference(body.preferredLanguage)) data.preferredLanguage = body.preferredLanguage;

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ success: true, user: toPublicUser(auth.user) }, { headers: noStoreHeaders() });
    }

    const user = await prisma.user.update({
      where: { id: auth.user.id },
      data,
    });
    return NextResponse.json({ success: true, user: toPublicUser(user) }, { headers: noStoreHeaders() });
  } catch (error: unknown) {
    return jsonError(error, "Unable to update profile");
  }
}
