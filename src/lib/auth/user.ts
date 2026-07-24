import type { User } from "@prisma/client";

export function toPublicUser(user: User) {
  return {
    id: user.id,
    username: user.name,
    name: user.name,
    email: user.email,
    mobileNumber: user.mobileNumber || "",
    dateOfBirth: user.dateOfBirth?.toISOString().slice(0, 10) || "",
    hasPassword: Boolean(user.passwordHash),
    profileImage: user.profileImage || "",
    language: user.preferredLanguage === "en" ? "en" : "ta",
    role: user.role.toLowerCase(),
    emailVerified: user.emailVerified,
    createdAt: user.createdAt.getTime(),
    lastLogin: user.lastLogin?.toISOString() || null,
  };
}
