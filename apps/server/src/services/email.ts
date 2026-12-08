import { Resend } from "resend";
import { env } from "../config/env.js";

const resend = new Resend(env.resendApiKey);

export async function sendOtpEmail(email: string, code: string): Promise<void> {
  const { error } = await resend.emails.send({
    from: env.otpFromEmail,
    to: email,
    subject: "Your neuscreen login code",
    html: `
      <div style="font-family: sans-serif; max-width: 400px; margin: 0 auto; padding: 32px;">
        <h2 style="margin: 0 0 16px;">Your login code</h2>
        <p style="font-size: 36px; font-weight: bold; letter-spacing: 8px; margin: 16px 0; color: #6366f1;">
          ${code}
        </p>
        <p style="color: #666; font-size: 14px;">
          This code expires in 10 minutes. If you didn't request this, you can safely ignore this email.
        </p>
      </div>
    `,
  });

  if (error) {
    console.error("Failed to send OTP email:", error);
    throw new Error("Failed to send verification email");
  }
}
