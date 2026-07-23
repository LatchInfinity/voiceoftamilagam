import { NextRequest, NextResponse } from "next/server";
import { getSessionCookieName, validateSession } from "@/lib/admin-session";

export async function GET(request: NextRequest) {
  const sessionCookie = request.cookies.get(getSessionCookieName());
  if (!validateSession(sessionCookie?.value)) {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
  return NextResponse.json({ authenticated: true });
}
