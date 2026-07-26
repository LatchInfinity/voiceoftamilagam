import crypto from "crypto";
import { compareSync, hashSync } from "bcryptjs";
import { isStrongPassword } from "@/lib/auth/validation";

const SCRYPT_KEY_LENGTH = 64;
const PASSWORD_HASH_PREFIX = "scrypt";
const BCRYPT_ROUNDS = 12;

export function isValidPassword(password: unknown): password is string {
  return isStrongPassword(password);
}

export function hashPassword(password: string): string {
  return hashSync(password, BCRYPT_ROUNDS);
}

function verifyScryptPassword(password: string, storedHash: string): boolean {
  const [prefix, legacySalt, hash] = storedHash.split(":");
  if (prefix !== PASSWORD_HASH_PREFIX || !legacySalt || !hash) return false;
  const candidate = crypto.scryptSync(password, legacySalt, SCRYPT_KEY_LENGTH).toString("hex");
  const left = Buffer.from(candidate, "hex");
  const right = Buffer.from(hash, "hex");
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash) return false;
  if (storedHash.startsWith(`${PASSWORD_HASH_PREFIX}:`)) {
    return verifyScryptPassword(password, storedHash);
  }
  return compareSync(password, storedHash);
}
