import { NextRequest, NextResponse } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest } from "@/lib/auth/session";
import { noStoreHeaders } from "@/lib/auth/http";
import { toPublicUser } from "@/lib/auth/user";
import { getDummyAuthUser, isDummyAuthEnabled } from "@/lib/auth/dummy-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!isPrismaConfigured()) {
    if (isDummyAuthEnabled()) {
      const user = getDummyAuthUser(request);
      return NextResponse.json(
        { success: Boolean(user), user },
        { status: user ? 200 : 401, headers: noStoreHeaders() },
      );
    }
    return NextResponse.json({ success: false, user: null }, { status: 503, headers: noStoreHeaders() });
  }

  try {
    const prisma = getPrisma();
    const auth = await authenticateRequest(prisma, request);
    return NextResponse.json({ success: true, user: toPublicUser(auth.user) }, { headers: noStoreHeaders() });
  } catch {
    return NextResponse.json({ success: false, user: null }, { status: 401, headers: noStoreHeaders() });
  }
}
