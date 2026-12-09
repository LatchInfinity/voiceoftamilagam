export const DEMO_CREDENTIALS = { mobileNumber: "9000000000", otp: "123456" } as const;
export const DEMO_READER_ID = "kural-demo-reader";
export const DEMO_EMAIL = "reader@demo.invalid";

export function isDummyAuthEnabled(): boolean {
  // This edition ships as a demo. Live deployments explicitly select verified reader accounts.
  return (process.env.KURAL_DUMMY_AUTH ?? "true") === "true";
}
