import { getDbInstance } from "./db";
import { getPrisma, isPrismaConfigured } from "./prisma";

/**
 * True on a Vercel deployment. Whether the PostgreSQL feed can actually be used there is
 * sharedFeedReady(); without it the feed lives in the instance's SQLite file in /tmp.
 */
export function usesSharedFeed(): boolean {
  return Boolean(process.env.VERCEL);
}

const SHARED_FEED_RECHECK_MS = 60_000;
// A probe that failed (slow cold start, connection error) says nothing about the schema: retry soon.
const SHARED_FEED_ERROR_RECHECK_MS = 5_000;
const SHARED_FEED_PROBE_TIMEOUT_MS = 5_000;
// Objects created by the reader_storage migration (the view also needs news.feed_data).
const SHARED_FEED_READY_SQL = "SELECT (to_regclass('reader_articles') IS NOT NULL"
  + " AND to_regclass('feed_sync_leases') IS NOT NULL AND to_regclass('feed_settings') IS NOT NULL) AS ready";

let sharedFeedState: { ready: boolean; checkedAt: number; errored: boolean } | null = null;
let sharedFeedProbe: Promise<boolean> | null = null;

/**
 * True when the feed is read from and written to PostgreSQL: on Vercel, with DATABASE_URL set
 * and the reader_storage migration applied. Otherwise the feed lives in the SQLite file
 * (data/kural.db locally, /tmp/kural-data on Vercel). A positive answer is kept for the life of
 * the instance; a negative one is checked again after a minute, so applying the migration needs
 * no redeploy.
 */
export async function sharedFeedReady(): Promise<boolean> {
  if (!usesSharedFeed() || !isPrismaConfigured()) return false;
  if (sharedFeedState?.ready) return true;
  if (sharedFeedState && Date.now() - sharedFeedState.checkedAt
    < (sharedFeedState.errored ? SHARED_FEED_ERROR_RECHECK_MS : SHARED_FEED_RECHECK_MS)) return false;
  sharedFeedProbe ??= probeSharedFeed().finally(() => { sharedFeedProbe = null; });
  return sharedFeedProbe;
}

async function probeSharedFeed(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let ready = false;
  let errored = false;
  let reason = "the reader_storage migration is not applied (run `prisma migrate deploy`)";
  try {
    const rows = await Promise.race([
      getPrisma().$queryRawUnsafe<{ ready: boolean | null }[]>(SHARED_FEED_READY_SQL),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer within ${SHARED_FEED_PROBE_TIMEOUT_MS} ms`)), SHARED_FEED_PROBE_TIMEOUT_MS);
      }),
    ]);
    ready = rows[0]?.ready === true;
  } catch (err: unknown) {
    errored = true;
    reason = `PostgreSQL is unavailable: ${errorText(err)}`;
  } finally {
    clearTimeout(timer);
  }
  // Log changes only, not every re-check of a store that is still not ready.
  if (ready) console.log("[FEED] Using the PostgreSQL feed");
  else if (!sharedFeedState) console.warn(`[FEED] Using the SQLite feed: ${reason}`);
  sharedFeedState = { ready, checkedAt: Date.now(), errored };
  return ready;
}

// PostgreSQL, Node socket, Prisma and driver-adapter codes for a missing table, view or column,
// or a connection that failed: the PostgreSQL feed cannot answer, but the query itself is fine.
const UNAVAILABLE_ERROR_CODES = new Set([
  "42P01", "42703", "3F000", "3D000", "28000", "28P01", "53300", "57P01", "57P02", "57P03",
  "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN",
  "P1000", "P1001", "P1002", "P1003", "P1008", "P1010", "P1011", "P1017", "P2021", "P2022", "P2024", "P2037",
  "TableDoesNotExist", "ColumnNotFound", "DatabaseNotReachable", "DatabaseDoesNotExist", "DatabaseAccessDenied",
  "AuthenticationFailed", "TlsConnectionError", "ConnectionClosed", "SocketTimeout", "TooManyConnections",
]);
const UNAVAILABLE_ERROR_MESSAGE = /relation "[^"]*" does not exist|does not exist in the current database|can't reach database server|connection terminated|timeout exceeded when trying to connect|too many clients/i;

/**
 * True when a PostgreSQL feed query failed because a relation is missing or the database could
 * not be reached, so the SQLite feed should serve the request instead. Prisma wraps raw-query
 * failures (P2010) around the driver error, so nested causes are inspected too.
 */
/**
 * True when DATABASE_URL is set on Vercel but the last readiness probe could not reach
 * PostgreSQL (as opposed to answering that the migration is missing). A sync should wait for
 * the database then, rather than fill the instance's temporary SQLite feed.
 */
export function sharedFeedProbeErrored(): boolean {
  return usesSharedFeed() && isPrismaConfigured() && Boolean(sharedFeedState && !sharedFeedState.ready && sharedFeedState.errored);
}

export function isFeedStoreUnavailableError(err: unknown): boolean {
  const queue: unknown[] = [err];
  for (let index = 0; index < queue.length && index < 12; index++) {
    const item = queue[index];
    if (!item || typeof item !== "object") continue;
    const fields = item as Record<string, unknown>;
    for (const key of ["code", "kind", "originalCode"]) {
      const value = fields[key];
      // Class 08 is PostgreSQL's connection_exception.
      if (typeof value === "string" && (UNAVAILABLE_ERROR_CODES.has(value) || /^08[0-9A-Z]{3}$/.test(value))) return true;
    }
    if (typeof fields.message === "string" && UNAVAILABLE_ERROR_MESSAGE.test(fields.message)) return true;
    queue.push(fields.cause, fields.meta, fields.driverAdapterError);
    if (Array.isArray(fields.errors)) queue.push(...fields.errors);
  }
  return false;
}

// Prisma messages span several lines; keep each log entry on one.
function errorText(err: unknown): string {
  return (err instanceof Error ? err.message : String(err)).replace(/\s+/g, " ").trim();
}

// Normalizes a caller-supplied timestamp for `created_at > ?` filters. SQLite stores
// created_at as UTC 'YYYY-MM-DD HH:MM:SS' text, so an ISO value must be converted or
// the string comparison misses same-day rows. PostgreSQL's CAST(? AS timestamp) accepts
// the same layout, so it suits whichever store serves the read. Milliseconds are kept
// when present, for PostgreSQL's TIMESTAMP(3) column; SQLite rows hold whole seconds and
// a stored second sorts before any fraction of itself, so `>` matches the same rows there.
// Returns null for unparseable input.
export function toFeedTimestamp(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed) ? `${trimmed.replace(" ", "T")}Z` : trimmed);
  if (Number.isNaN(date.getTime())) return null;
  const iso = date.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, date.getUTCMilliseconds() ? 23 : 19)}`;
}

// Callers supply application-owned SQL with positional parameters for input values.
export async function readFeedRows<T>(sql: string, ...values: (string | number)[]): Promise<T[]> {
  if (await sharedFeedReady()) {
    try {
      return await readSharedFeedRows<T>(sql, values);
    } catch (err: unknown) {
      if (!isFeedStoreUnavailableError(err)) throw err;
      console.error(`[FEED] PostgreSQL read failed, serving this request from SQLite: ${errorText(err)}`);
    }
  }
  return getDbInstance().prepare(sql).all(...values) as T[];
}

async function readSharedFeedRows<T>(sql: string, values: (string | number)[]): Promise<T[]> {
  let position = 0;
  const query = sql.replace(/\bFROM articles\b/g, "FROM reader_articles")
    .replace(/\b(published_at|created_at) (>=|>) \?/g, "$1 $2 CAST(? AS timestamp)")
    .replace(/\?/g, () => `$${++position}`);
  const rows = await getPrisma().$queryRawUnsafe<Record<string, unknown>[]>(query, ...values);
  return rows.map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [
    name, value instanceof Date ? value.toISOString() : typeof value === "bigint" ? Number(value) : value,
  ]))) as T[];
}
