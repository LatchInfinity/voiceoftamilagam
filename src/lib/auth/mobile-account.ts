import type { PrismaClient, User } from "@prisma/client";
import { mobileNumberToAuthEmail } from "./validation";

/**
 * The account a mobile number signs in to: the one created by mobile signup (its internal
 * email is derived from the number), else the oldest verified account that gave this number.
 */
export async function findMobileAccount(prisma: PrismaClient, mobileNumber: string): Promise<User | null> {
  const mobileAccount = await prisma.user.findUnique({ where: { email: mobileNumberToAuthEmail(mobileNumber) } });
  if (mobileAccount) return mobileAccount;
  return prisma.user.findFirst({ where: { mobileNumber, emailVerified: true }, orderBy: { createdAt: "asc" } });
}
