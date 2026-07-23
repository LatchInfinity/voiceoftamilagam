import crypto from "crypto";
import fs from "fs";
import path from "path";

const DEV_ADMIN_SECRET = "kural-dev-admin-secret";
const LEGACY_DEV_ADMIN_SECRET = "kural-admin-secret-2026";
const SESSION_DURATION_MS = 60 * 60 * 1000;
const USERS_FILE = path.join(process.cwd(), "data", "admin-users.json");
const SCRYPT_PREFIX = "scrypt";

export interface AdminUser {
  email: string;
  passwordHash: string;
  createdAt: string;
}

export interface AdminSession {
  sessionId: string;
  createdAt: number;
  expiresAt: number;
}

function getAdminSecret(): string | null {
  const secret = process.env.ADMIN_SECRET?.trim();
  if (secret) return secret;
  return process.env.NODE_ENV === "production" ? null : DEV_ADMIN_SECRET;
}

function getAdminSetupToken(): string | null {
  return process.env.ADMIN_SETUP_TOKEN?.trim() || process.env.ADMIN_SECRET?.trim() || null;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function timingSafeEqualHex(a: string, b: string): boolean {
  try {
    const left = Buffer.from(a, "hex");
    const right = Buffer.from(b, "hex");
    return left.length === right.length && crypto.timingSafeEqual(left, right);
  } catch {
    return false;
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${SCRYPT_PREFIX}:${salt}:${hash}`;
}

function legacyHashPassword(password: string, secret: string): string {
  return crypto.createHash("sha256").update(password + secret).digest("hex");
}

function verifyPassword(password: string, storedHash: string, secret: string): boolean {
  if (storedHash.startsWith(`${SCRYPT_PREFIX}:`)) {
    const [, salt, hash] = storedHash.split(":");
    if (!salt || !hash) return false;
    const candidate = crypto.scryptSync(password, salt, 64).toString("hex");
    return timingSafeEqualHex(candidate, hash);
  }

  const legacyHash = legacyHashPassword(password, secret);
  return timingSafeEqualHex(legacyHash, storedHash);
}

function loadUsers(): AdminUser[] {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(USERS_FILE, "utf-8"));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {}
  return [];
}

function saveUsers(users: AdminUser[]): void {
  const dir = path.dirname(USERS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}

export function registerAdmin(
  email: string,
  password: string,
  setupToken?: string,
): { success: boolean; error?: string } {
  const secret = getAdminSecret();
  if (!secret) {
    return { success: false, error: "ADMIN_SECRET is required" };
  }

  const users = loadUsers();
  if (users.length > 0) {
    return { success: false, error: "Admin signup is closed" };
  }

  if (process.env.NODE_ENV === "production") {
    const expectedToken = getAdminSetupToken();
    if (!expectedToken || setupToken !== expectedToken) {
      return { success: false, error: "Invalid admin setup token" };
    }
  }

  const normalizedEmail = normalizeEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { success: false, error: "Invalid email address" };
  }

  users.push({
    email: normalizedEmail,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  });
  saveUsers(users);
  return { success: true };
}

export function verifyAdminCredentials(email: string, password: string): boolean {
  const secret = getAdminSecret();
  if (!secret) return false;

  const users = loadUsers();
  const user = users.find((u) => u.email === normalizeEmail(email));
  if (!user) return false;
  if (verifyPassword(password, user.passwordHash, secret)) return true;
  return process.env.NODE_ENV !== "production" && verifyPassword(password, user.passwordHash, LEGACY_DEV_ADMIN_SECRET);
}

export function hasAdminUsers(): boolean {
  return loadUsers().length > 0;
}

export function validateSession(sessionId: string | undefined): boolean {
  const secret = getAdminSecret();
  if (!secret || !sessionId) return false;

  try {
    const decoded = Buffer.from(sessionId, "hex").toString("utf-8");
    const [createdStr, nonce, signature] = decoded.split("|");
    if (!createdStr || !nonce || !signature) return false;

    const created = parseInt(createdStr, 10);
    if (!Number.isFinite(created)) return false;
    const expectedSig = crypto.createHmac("sha256", secret).update(`${createdStr}|${nonce}`).digest("hex");
    if (!timingSafeEqualHex(signature, expectedSig)) return false;
    if (Date.now() - created > SESSION_DURATION_MS) return false;
    return true;
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  const secret = getAdminSecret();
  if (!secret) {
    throw new Error("ADMIN_SECRET is required");
  }

  const now = Date.now().toString();
  const nonce = crypto.randomBytes(16).toString("hex");
  const sig = crypto.createHmac("sha256", secret).update(`${now}|${nonce}`).digest("hex");
  return Buffer.from(`${now}|${nonce}|${sig}`).toString("hex");
}

export function getSessionCookieName(): string {
  return "kural-admin-session";
}

export function getSessionDurationMs(): number {
  return SESSION_DURATION_MS;
}
