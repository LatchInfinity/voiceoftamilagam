import { getDbInstance } from "./db";
import { getPrisma } from "./prisma";

export function usesSharedFeed(): boolean {
  return Boolean(process.env.VERCEL);
}

// Normalizes a caller-supplied timestamp for `created_at > ?` filters. SQLite stores
// created_at as UTC 'YYYY-MM-DD HH:MM:SS' text, so an ISO value must be converted or
// the string comparison misses same-day rows. Returns null for unparseable input.
export function toFeedTimestamp(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed) ? `${trimmed.replace(" ", "T")}Z` : trimmed);
  if (Number.isNaN(date.getTime())) return null;
  const iso = date.toISOString();
  return usesSharedFeed() ? iso : iso.slice(0, 19).replace("T", " ");
}

// Callers supply application-owned SQL with positional parameters for input values.
export async function readFeedRows<T>(sql: string, ...values: (string | number)[]): Promise<T[]> {
  if (!usesSharedFeed()) return getDbInstance().prepare(sql).all(...values) as T[];

  let position = 0;
  const query = sql.replace(/\bFROM articles\b/g, "FROM reader_articles")
    .replace(/\b(published_at|created_at) (>=|>) \?/g, "$1 $2 CAST(? AS timestamp)")
    .replace(/\?/g, () => `$${++position}`);
  const rows = await getPrisma().$queryRawUnsafe<Record<string, unknown>[]>(query, ...values);
  return rows.map((row) => Object.fromEntries(Object.entries(row).map(([name, value]) => [
    name, value instanceof Date ? value.toISOString() : typeof value === "bigint" ? Number(value) : value,
  ]))) as T[];
}
