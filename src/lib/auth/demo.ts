import type { AuthOtpPurpose } from "./otp";
import { normalizeMobileNumber } from "./validation";

export const DEMO_CREDENTIALS = { mobileNumber: "9000000000", otp: "123456", password: "Kural@2026" } as const;
export type DemoCredentials = typeof DEMO_CREDENTIALS;
export const DEMO_READER_ID = "kural-demo-reader";
export const DEMO_EMAIL = "reader@demo.invalid";

export function isDummyAuthEnabled(): boolean {
  // This edition ships as a demo. Live deployments explicitly select verified reader accounts.
  return (process.env.KURAL_DUMMY_AUTH ?? "true") === "true";
}

export function isDemoOtpRequest(purpose: AuthOtpPurpose, mobileNumber: unknown): boolean {
  return (purpose === "LOGIN" || purpose === "SIGNUP")
    && normalizeMobileNumber(mobileNumber) === DEMO_CREDENTIALS.mobileNumber;
}
