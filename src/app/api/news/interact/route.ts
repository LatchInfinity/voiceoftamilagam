import { NextRequest, NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { getDbInstance } from "@/lib/db";
import { jsonError, requireSameOrigin } from "@/lib/auth/http";
import { checkRateLimit } from "@/lib/auth/rate-limit";
import { getRequestIp } from "@/lib/auth/session";
import { isFeedStoreUnavailableError, sharedFeedReady } from "@/lib/feed-reader";

export const runtime = "nodejs";

const INTERACT_WINDOW_MS = 10 * 60 * 1000;

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
  } catch (error) {
    return jsonError(error, "Origin validation failed");
  }

  const body: unknown = await request.json().catch(() => null);
  const { articleId, action } = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;

  if (typeof articleId !== "string" || !articleId || articleId.length > 200 || typeof action !== "string" || !action) {
    return NextResponse.json({ error: "articleId and action required" }, { status: 400 });
  }

  const validActions = ["play", "share", "save", "unsave", "react"];
  if (!validActions.includes(action)) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  // These counters drive the public Trending order, so one client may count each
  // action on an article only once per window, with an overall per-client cap.
  const ip = getRequestIp(request);
  if (
    !checkRateLimit(`interact-ip:${ip}`, 60, INTERACT_WINDOW_MS)
    || !checkRateLimit(`interact:${ip}:${articleId}:${action}`, 1, INTERACT_WINDOW_MS)
  ) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const colMap: Record<string, string> = {
    play: "plays_count",
    share: "shares_count",
    save: "saves_count",
    unsave: "saves_count",
    react: "reactions_count",
  };

  const col = colMap[action];
  const delta = action === "unsave" ? -1 : 1;

  // Count in the store the feed is read from: PostgreSQL when it is ready, else SQLite (as reads do
  // for a request whose PostgreSQL query fails because the store is unavailable).
  if (await sharedFeedReady()) {
    try {
      await getPrisma().$executeRawUnsafe(`UPDATE news SET ${col} = GREATEST(0, ${col} + $1::integer) WHERE id = $2`, delta, articleId);
      return NextResponse.json({ success: true });
    } catch (err: unknown) {
      if (!isFeedStoreUnavailableError(err)) throw err;
      console.error("[NEWS INTERACT] PostgreSQL unavailable, counting in SQLite:", err instanceof Error ? err.message : String(err));
    }
  }
  getDbInstance().prepare(`UPDATE articles SET ${col} = MAX(0, ${col} + ?), updated_at = datetime('now') WHERE id = ?`).run(delta, articleId);

  return NextResponse.json({ success: true });
}
