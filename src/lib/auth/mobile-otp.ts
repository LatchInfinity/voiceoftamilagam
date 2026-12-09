import { AuthError } from "./session";

export async function verifyPhoneNumber(mobileNumber: string, code?: string): Promise<void> {
  const account = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const service = process.env.TWILIO_VERIFY_SERVICE_SID;
  if (!account || !token || !service) throw new AuthError("Phone verification is not configured", 503);

  const body = new URLSearchParams({ To: `+91${mobileNumber}` });
  if (code) body.set("Code", code);
  else body.set("Channel", "whatsapp");

  const endpoint = code ? "VerificationCheck" : "Verifications";
  const response = await fetch(`https://verify.twilio.com/v2/Services/${encodeURIComponent(service)}/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Basic ${Buffer.from(`${account}:${token}`).toString("base64")}` },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 429) throw new AuthError("Too many verification attempts", 429);
  if (code && response.status === 404) throw new AuthError("Invalid or expired verification code", 400);
  if (!response.ok) throw new AuthError("Phone verification is unavailable", 503);
  const result = await response.json();
  if (result.to !== `+91${mobileNumber}` || result.status !== (code ? "approved" : "pending")) {
    throw new AuthError(code ? "Invalid verification code" : "Unable to send verification code", code ? 400 : 503);
  }
}
