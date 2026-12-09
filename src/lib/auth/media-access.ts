import type { NextRequest } from "next/server";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";
import { authenticateRequest, AuthError } from "./session";
import { authenticateDummyRequest, isDummyAuthEnabled } from "./dummy-session";
import { requireSameOrigin } from "./http";
import { DEMO_READER_ID } from "./demo";
import { checkRateLimit } from "./rate-limit";

type MediaOperation = "upload" | "narration";

export async function authorizeMedia(request: NextRequest, operation: MediaOperation) {
  const userId = await authenticateMedia(request, operation);
  await consumeMediaQuota(userId, operation);
  return userId;
}

// Origin, CSRF and session checks only; does not use up the hourly quota.
export async function authenticateMedia(request: NextRequest, operation: MediaOperation): Promise<string> {
  requireSameOrigin(request);
  const options = { requireCsrf: true };
  if (!isPrismaConfigured()) {
    if (!isDummyAuthEnabled()) throw new AuthError("Authentication is unavailable", 503);
    return authenticateDummyRequest(request, options).id;
  }

  const { user } = await authenticateRequest(getPrisma(), request, options);
  if (operation === "upload" && user.id === DEMO_READER_ID) throw new AuthError("Demo profile is read-only", 403);
  return user.id;
}

// Uses up one unit of the user's hourly quota; throws AuthError 429 when it is exhausted.
export async function consumeMediaQuota(userId: string, operation: MediaOperation): Promise<void> {
  const limit = operation === "upload" ? 12 : 120;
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
