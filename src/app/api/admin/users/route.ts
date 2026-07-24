import { NextRequest, NextResponse } from "next/server";
import { getDbInstance } from "@/lib/db";
import { getSessionCookieName, validateSession } from "@/lib/admin-session";
import { getPrisma, isPrismaConfigured } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface ApiResponse {
  success: boolean;
  data?: unknown;
  error?: string;
}

function isAuthorized(request: NextRequest): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  const cookieName = getSessionCookieName();
  const sessionId = request.cookies.get(cookieName)?.value;
  return validateSession(sessionId);
}

interface DbUser {
  id: string;
  username: string;
  email: string;
  password_hash: string;
  profile_image: string;
  language: string;
  role: string;
  blocked: number;
  blocked_at: string | null;
  blocked_by: string | null;
  ban_reason: string | null;
  points: number;
  level: number;
  reading_streak: number;
  listening_streak: number;
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
}

function toAdminRole(role: string): "USER" | "ADMIN" | "MODERATOR" | null {
  const normalized = role.trim().toUpperCase();
  if (normalized === "USER" || normalized === "ADMIN" || normalized === "MODERATOR") return normalized;
  return null;
}

async function getPostgresUsers() {
  const prisma = getPrisma();
  const [users, blockedUsers, adminUsers, activeSessions] = await Promise.all([
    prisma.user.findMany({ orderBy: { createdAt: "desc" } }),
    prisma.user.count({ where: { blocked: true } }),
    prisma.user.count({ where: { role: "ADMIN" } }),
    prisma.userSession.count({
      where: {
        revokedAt: null,
        expiresAt: { gt: new Date() },
        lastSeenAt: { gt: new Date(Date.now() - 15 * 60 * 1000) },
      },
    }),
  ]);

  const safeUsers = users.map((u) => ({
    id: u.id,
    username: u.name,
    email: u.email,
    profileImage: u.profileImage || "",
    language: u.preferredLanguage,
    role: u.role.toLowerCase(),
    blocked: u.blocked,
    blockedAt: u.blockedAt?.toISOString() || null,
    blockedBy: u.blockedBy,
    banReason: u.banReason,
    points: u.points,
    level: u.level,
    readingStreak: u.readingStreak,
    listeningStreak: u.listeningStreak,
    lastActiveAt: u.lastActiveAt?.toISOString() || u.lastLogin?.toISOString() || null,
    createdAt: u.createdAt.toISOString(),
    updatedAt: u.updatedAt.toISOString(),
  }));

  return {
    users: safeUsers,
    totalUsers: users.length,
    blockedUsers,
    adminUsers,
    activeUsers: Math.max(0, users.length - blockedUsers),
    activeSessions,
  };
}

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" } satisfies ApiResponse, { status: 401 });
  }

  try {
    if (isPrismaConfigured()) {
      return NextResponse.json({
        success: true,
        data: await getPostgresUsers(),
      } satisfies ApiResponse);
    }

    const db = getDbInstance();
    const users = db.prepare("SELECT * FROM users ORDER BY created_at DESC").all() as DbUser[];
    const totalUsers = users.length;
    const blockedUsers = users.filter((u) => u.blocked === 1).length;
    const adminUsers = users.filter((u) => u.role === "admin").length;

    const safeUsers = users.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      profileImage: u.profile_image,
      language: u.language,
      role: u.role,
      blocked: u.blocked === 1,
      blockedAt: u.blocked_at,
      blockedBy: u.blocked_by,
      banReason: u.ban_reason,
      points: u.points,
      level: u.level,
      readingStreak: u.reading_streak,
      listeningStreak: u.listening_streak,
      lastActiveAt: u.last_active_at,
      createdAt: u.created_at,
      updatedAt: u.updated_at,
    }));

    return NextResponse.json({
      success: true,
      data: {
        users: safeUsers,
        totalUsers,
        blockedUsers,
        adminUsers,
        activeUsers: totalUsers - blockedUsers,
      },
    } satisfies ApiResponse);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ success: false, error: message } satisfies ApiResponse, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ success: false, error: "Unauthorized" } satisfies ApiResponse, { status: 401 });
  }

  let body: { action: string; params?: Record<string, unknown> };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" } satisfies ApiResponse, { status: 400 });
  }

  const { action, params = {} } = body;
  try {
    if (isPrismaConfigured()) {
      const prisma = getPrisma();
      switch (action) {
        case "sync":
          return NextResponse.json({ success: true, data: { synced: 0 } } satisfies ApiResponse);

        case "block": {
          const userId = params.userId as string;
          const reason = (params.reason as string) || "Blocked by admin";
          if (!userId) {
            return NextResponse.json({ success: false, error: "userId is required" } satisfies ApiResponse, { status: 400 });
          }
          const existing = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
          if (!existing) {
            return NextResponse.json({ success: false, error: "User not found" } satisfies ApiResponse, { status: 404 });
          }
          await prisma.$transaction([
            prisma.user.update({
              where: { id: userId },
              data: { blocked: true, blockedAt: new Date(), blockedBy: "admin", banReason: reason },
            }),
            prisma.userSession.updateMany({
              where: { userId, revokedAt: null },
              data: { revokedAt: new Date() },
            }),
          ]);
          return NextResponse.json({ success: true, data: { userId, blocked: true } } satisfies ApiResponse);
        }

        case "unblock": {
          const userId = params.userId as string;
          if (!userId) {
            return NextResponse.json({ success: false, error: "userId is required" } satisfies ApiResponse, { status: 400 });
          }
          await prisma.user.update({
            where: { id: userId },
            data: { blocked: false, blockedAt: null, blockedBy: null, banReason: null },
          });
          return NextResponse.json({ success: true, data: { userId, blocked: false } } satisfies ApiResponse);
        }

        case "delete": {
          const userId = params.userId as string;
          if (!userId) {
            return NextResponse.json({ success: false, error: "userId is required" } satisfies ApiResponse, { status: 400 });
          }
          const existing = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } });
          if (!existing) {
            return NextResponse.json({ success: false, error: "User not found" } satisfies ApiResponse, { status: 404 });
          }
          if (existing.role === "ADMIN") {
            return NextResponse.json({ success: false, error: "Cannot delete admin users" } satisfies ApiResponse, { status: 400 });
          }
          await prisma.user.delete({ where: { id: userId } });
          return NextResponse.json({ success: true, data: { deletedId: userId } } satisfies ApiResponse);
        }

        case "update-role": {
          const userId = params.userId as string;
          const role = typeof params.role === "string" ? toAdminRole(params.role) : null;
          if (!userId || !role) {
            return NextResponse.json({ success: false, error: "Valid userId and role are required" } satisfies ApiResponse, { status: 400 });
          }
          await prisma.user.update({ where: { id: userId }, data: { role } });
          return NextResponse.json({ success: true, data: { userId, role: role.toLowerCase() } } satisfies ApiResponse);
        }

        case "add-points": {
          const userId = params.userId as string;
          const points = params.points as number;
          if (!userId || typeof points !== "number") {
            return NextResponse.json({ success: false, error: "userId and points are required" } satisfies ApiResponse, { status: 400 });
          }
          await prisma.user.update({
            where: { id: userId },
            data: { points: { increment: points } },
          });
          return NextResponse.json({ success: true, data: { userId, addedPoints: points } } satisfies ApiResponse);
        }

        default:
          return NextResponse.json({ success: false, error: `Unknown action: ${action}` } satisfies ApiResponse, { status: 400 });
      }
    }

    const db = getDbInstance();
    switch (action) {
      case "sync": {
        const users = (params.users as Array<Record<string, unknown>>) || [];
        let synced = 0;
        const upsert = db.prepare(`
          INSERT INTO users (id, username, email, password_hash, profile_image, language, points, level, reading_streak, listening_streak, last_active_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            username = excluded.username,
            email = excluded.email,
            password_hash = excluded.password_hash,
            profile_image = excluded.profile_image,
            language = excluded.language,
            points = excluded.points,
            level = excluded.level,
            reading_streak = excluded.reading_streak,
            listening_streak = excluded.listening_streak,
            last_active_at = excluded.last_active_at,
            updated_at = datetime('now')
        `);
        for (const u of users) {
          const id = typeof u.id === "string" ? u.id.trim() : "";
          const username = typeof u.username === "string" ? u.username.trim() : "";
          const email = typeof u.email === "string" ? u.email.trim().toLowerCase() : "";
          const passwordHash = typeof u.passwordHash === "string" ? u.passwordHash : "";
          if (!id || !username || !email || !passwordHash) continue;

          upsert.run(
            id, username, email, passwordHash,
            u.profileImage || "", u.language || "ta",
            u.points || 0, u.level || 1,
            u.readingStreak || 0, u.listeningStreak || 0,
            u.lastActiveAt || null,
            u.createdAt || new Date().toISOString(),
            new Date().toISOString(),
          );
          synced++;
        }
        return NextResponse.json({ success: true, data: { synced } } satisfies ApiResponse);
      }

      case "block": {
        const userId = params.userId as string;
        const reason = (params.reason as string) || "Blocked by admin";
        if (!userId) {
          return NextResponse.json({ success: false, error: "userId is required" } satisfies ApiResponse, { status: 400 });
        }
        const existing = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
        if (!existing) {
          return NextResponse.json({ success: false, error: "User not found" } satisfies ApiResponse, { status: 404 });
        }
        db.prepare("UPDATE users SET blocked = 1, blocked_at = datetime('now'), blocked_by = 'admin', ban_reason = ?, updated_at = datetime('now') WHERE id = ?").run(reason, userId);
        return NextResponse.json({ success: true, data: { userId, blocked: true } } satisfies ApiResponse);
      }

      case "unblock": {
        const userId = params.userId as string;
        if (!userId) {
          return NextResponse.json({ success: false, error: "userId is required" } satisfies ApiResponse, { status: 400 });
        }
        db.prepare("UPDATE users SET blocked = 0, blocked_at = NULL, blocked_by = NULL, ban_reason = NULL, updated_at = datetime('now') WHERE id = ?").run(userId);
        return NextResponse.json({ success: true, data: { userId, blocked: false } } satisfies ApiResponse);
      }

      case "delete": {
        const userId = params.userId as string;
        if (!userId) {
          return NextResponse.json({ success: false, error: "userId is required" } satisfies ApiResponse, { status: 400 });
        }
        const existing = db.prepare("SELECT id, role FROM users WHERE id = ?").get(userId) as { id: string; role: string } | undefined;
        if (!existing) {
          return NextResponse.json({ success: false, error: "User not found" } satisfies ApiResponse, { status: 404 });
        }
        if (existing.role === "admin") {
          return NextResponse.json({ success: false, error: "Cannot delete admin users" } satisfies ApiResponse, { status: 400 });
        }
        db.prepare("DELETE FROM users WHERE id = ?").run(userId);
        db.prepare("UPDATE comments SET status = 'deleted' WHERE user_id = ?").run(userId);
        return NextResponse.json({ success: true, data: { deletedId: userId } } satisfies ApiResponse);
      }

      case "update-role": {
        const userId = params.userId as string;
        const role = params.role as string;
        if (!userId || !role) {
          return NextResponse.json({ success: false, error: "userId and role are required" } satisfies ApiResponse, { status: 400 });
        }
        if (!["user", "admin", "moderator"].includes(role)) {
          return NextResponse.json({ success: false, error: "Invalid role" } satisfies ApiResponse, { status: 400 });
        }
        db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(role, userId);
        return NextResponse.json({ success: true, data: { userId, role } } satisfies ApiResponse);
      }

      case "add-points": {
        const userId = params.userId as string;
        const points = params.points as number;
        if (!userId || typeof points !== "number") {
          return NextResponse.json({ success: false, error: "userId and points are required" } satisfies ApiResponse, { status: 400 });
        }
        db.prepare("UPDATE users SET points = points + ?, updated_at = datetime('now') WHERE id = ?").run(points, userId);
        return NextResponse.json({ success: true, data: { userId, addedPoints: points } } satisfies ApiResponse);
      }

      default:
        return NextResponse.json({ success: false, error: `Unknown action: ${action}` } satisfies ApiResponse, { status: 400 });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal server error";
    return NextResponse.json({ success: false, error: message } satisfies ApiResponse, { status: 500 });
  }
}
