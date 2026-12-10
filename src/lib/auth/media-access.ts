import type { NextRequest } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest, AuthError, getRequestIp } from "./session";
import { authenticateDummyRequest, isDummyAuthEnabled } from "./dummy-session";
import { requireSameOrigin } from "./http";
import { DEMO_READER_ID } from "./demo";
import { checkRateLimit } from "./rate-limit";

type MediaOperation = "upload" | "narration";

export async function authorizeMedia(request: NextRequest, operation: MediaOperation) {
  const userId = await authenticateMedia(request, operation);
  await consumeMediaQuota(userId, operation, request);
  return userId;
}

// Origin, CSRF and session checks only; does not use up the hourly quota.
export async function authenticateMedia(request: NextRequest, operation: MediaOperation): Promise<string> {
  requireSameOrigin(request);
  const options = { requireCsrf: true };
  // Demo mode always uses the cookie-only session, whether or not DATABASE_URL is set.
  if (isDummyAuthEnabled()) {
    const user = authenticateDummyRequest(request, options);
    // The public demo account is shared by every visitor, so it cannot write to shared storage
    // (Postgres media_assets, which /api/upload/profile uses with a database or on Vercel).
    // Any production host is denied too (uploads there are not served). Only a local
    // disk-only dev setup keeps its uploads, as before.
    if (operation === "upload" && (isPrismaConfigured() || process.env.VERCEL || process.env.NODE_ENV === "production")) {
      throw new AuthError("Demo profile is read-only", 403);
    }
    return user.id;
  }
  if (!isPrismaConfigured()) throw new AuthError("Authentication is unavailable", 503);

  const { user } = await authenticateRequest(getPrisma(), request, options);
  if (operation === "upload" && user.id === DEMO_READER_ID) throw new AuthError("Demo profile is read-only", 403);
  return user.id;
}

// Uses up one unit of the user's hourly quota; throws AuthError 429 when it is exhausted.
export async function consumeMediaQuota(userId: string, operation: MediaOperation, request?: NextRequest): Promise<void> {
  const limit = operation === "upload" ? 12 : 120;
  // The demo reader never touches Postgres, so its quota stays in memory. Every visitor shares
  // the one public demo identity, so each visitor (IP) also gets its own smaller allowance and
  // one client cannot use up narration for everyone else on the instance.
  if (isDummyAuthEnabled()) {
    const perVisitor = operation === "upload" ? 6 : 40;
    const shared = operation === "upload" ? 60 : 600;
    const ip = request ? getRequestIp(request) : "unknown";
    if (!checkRateLimit(`${operation}:${userId}:${ip}`, perVisitor, 3600000)
      || !checkRateLimit(`${operation}:${userId}`, shared, 3600000)) {
      throw new AuthError("Hourly limit reached", 429);
    }
    return;
  }
  if (!isPrismaConfigured()) {
    if (!checkRateLimit(`${operation}:${userId}`, limit, 3600000)) throw new AuthError("Hourly limit reached", 429);
    return;
  }

  const prisma = getPrisma();
  const key = `${operation}:${userId}`;
  const rows = await prisma.$queryRaw<{ used: number }[]>`
    INSERT INTO request_quotas (key, used, reset_at)
    VALUES (${key}, 1, CURRENT_TIMESTAMP + INTERVAL '1 hour')
    ON CONFLICT (key) DO UPDATE SET
      used = CASE WHEN request_quotas.reset_at <= CURRENT_TIMESTAMP THEN 1 ELSE request_quotas.used + 1 END,
      reset_at = CASE WHEN request_quotas.reset_at <= CURRENT_TIMESTAMP THEN EXCLUDED.reset_at ELSE request_quotas.reset_at END
    WHERE request_quotas.reset_at <= CURRENT_TIMESTAMP OR request_quotas.used < ${limit}
    RETURNING used`;
  if (!rows.length) throw new AuthError("Hourly limit reached", 429);
}
