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

  const requestOrigin = normalizeOrigin(origin);
  if (!requestOrigin || !allowedRequestOrigins(request).has(requestOrigin)) {
    throw new AuthError("Origin validation failed", 403);
  }
}

function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function originFromHost(protocol: string | null | undefined, host: string | null | undefined): string | null {
  const cleanHost = host?.split(",")[0]?.trim();
  if (!cleanHost) return null;
  const cleanProtocol = protocol?.split(",")[0]?.trim().replace(/:$/, "") || "https";
  return normalizeOrigin(`${cleanProtocol}://${cleanHost}`);
}

function envOrigins(): string[] {
  return [
    process.env.KURAL_ALLOWED_ORIGINS,
    process.env.AUTH_ALLOWED_ORIGINS,
    process.env.NEXT_PUBLIC_SITE_URL,
    process.env.SITE_URL,
    process.env.RENDER_EXTERNAL_URL,
    process.env.NEXTAUTH_URL,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
    "https://voiceoftamilagam.onrender.com",
  ]
    .flatMap((value) => value?.split(",") || [])
    .map((value) => normalizeOrigin(value.trim()))
    .filter((value): value is string => Boolean(value));
}

function allowedRequestOrigins(request: NextRequest): Set<string> {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = request.headers.get("host");

  return new Set([
    normalizeOrigin(request.nextUrl.origin),
    originFromHost(forwardedProto, forwardedHost),
    originFromHost(forwardedProto, host),
    originFromHost("https", forwardedHost),
    originFromHost("https", host),
    ...envOrigins(),
  ].filter((value): value is string => Boolean(value)));
}

export function noStoreHeaders(): HeadersInit {
  return {
    "Cache-Control": "no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  };
}
