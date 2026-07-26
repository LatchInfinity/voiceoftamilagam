import { NextRequest, NextResponse } from "next/server";
import { AuthError } from "@/lib/auth/session";

export function jsonError(error: unknown, fallback = "Request failed"): NextResponse {
  if (error instanceof AuthError) {
    return NextResponse.json({ success: false, error: error.message }, { status: error.status, headers: noStoreHeaders() });
  }
  const message = process.env.NODE_ENV === "production"
    ? fallback
    : error instanceof Error ? error.message : fallback;
  return NextResponse.json({ success: false, error: message }, { status: 500, headers: noStoreHeaders() });
}

export function requireSameOrigin(request: NextRequest): void {
  const origin = request.headers.get("origin");
  if (!origin) return;

  const expected = request.nextUrl.origin;
  if (origin !== expected) {
    throw new AuthError("Origin validation failed", 403);
  }
}

export function noStoreHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  };
}
