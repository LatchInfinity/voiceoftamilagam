import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest } from "@/lib/auth/session";
import { noStoreHeaders } from "@/lib/auth/http";
import { toPublicUser } from "@/lib/auth/user";
import { getDummyAuthUser, isDummyAuthEnabled } from "@/lib/auth/dummy-session";

import { DEMO_CREDENTIALS } from "@/lib/auth/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const demoCredentials = isDummyAuthEnabled() ? DEMO_CREDENTIALS : undefined;
  // Demo mode always uses the cookie-only session, whether or not DATABASE_URL is set.
  if (isDummyAuthEnabled() || !isPrismaConfigured()) {
    if (isDummyAuthEnabled()) {
      const user = getDummyAuthUser(request);
      return NextResponse.json(
        { success: Boolean(user), user, demoCredentials },
        { status: user ? 200 : 401, headers: noStoreHeaders() },
      );
    }
    return NextResponse.json({ success: false, user: null }, { status: 503, headers: noStoreHeaders() });
  }

  try {
    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request);
    return NextResponse.json({ success: true, user: toPublicUser(auth.user), demoCredentials }, { headers: noStoreHeaders() });
  } catch {
    return NextResponse.json({ success: false, user: null, demoCredentials }, { status: 401, headers: noStoreHeaders() });
  }
}
