interface ResendResponse {
  id?: string;
  message?: string;
}

export async function sendEmailOtp(email: string, otp: string, purpose: "signup" | "login" | "reset" = "login"): Promise<void> {
  const from = process.env.EMAIL_FROM || process.env.RESEND_FROM_EMAIL;
  const resendKey = process.env.RESEND_API_KEY;
  const subject = purpose === "reset"
    ? "Reset your Kural password"
    : purpose === "signup"
      ? "Verify your Kural email"
      : "Your Kural login code";
  const text = purpose === "reset"
    ? `Your Kural password reset code is ${otp}. It expires in 5 minutes.`
    : `Your Kural verification code is ${otp}. It expires in 5 minutes.`;

  if (resendKey && from) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: email,
        subject,
        text,
      }),
    });

    if (!response.ok) {
      const data = await response.json().catch(() => ({})) as ResendResponse;
      throw new Error(data.message || "Unable to send OTP email");
    }
    return;
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(`[KURAL OTP] ${email}: ${otp}`);
    return;
  }

  throw new Error("Email provider is not configured");
}
