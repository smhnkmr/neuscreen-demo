import { Router, RequestHandler } from "express";
import { eq, and, gt } from "drizzle-orm";
import { validateBody } from "../middleware/validate.js";
import { requestOtpSchema, verifyOtpSchema } from "../schemas/auth.js";
import { db } from "../config/db.js";
import { users, otpCodes } from "../db/schema.js";
import {
  generateOtp,
  signSession,
  verifySession,
  SESSION_COOKIE_NAME,
  sessionCookieOptions,
} from "../services/auth.js";
import { sendOtpEmail } from "../services/email.js";

export function authRouter(otpLimiter: RequestHandler, verifyOtpLimiter: RequestHandler): Router {
  const router = Router();

  // Request OTP
  router.post(
    "/request-otp",
    otpLimiter,
    validateBody(requestOtpSchema),
    async (req, res) => {
      try {
        const { email } = req.body;

        // Upsert user
        await db
          .insert(users)
          .values({ email })
          .onConflictDoNothing({ target: users.email });

        // Generate and store OTP
        const code = generateOtp();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

        await db.insert(otpCodes).values({ email, code, expiresAt });

        // Send email
        await sendOtpEmail(email, code);

        res.json({ message: "Verification code sent" });
      } catch (err) {
        console.error("Request OTP error:", err);
        res.status(500).json({ error: "Failed to send verification code" });
      }
    }
  );

  // Verify OTP
  router.post("/verify-otp", verifyOtpLimiter, validateBody(verifyOtpSchema), async (req, res) => {
    try {
      const { email, code } = req.body;

      // Find valid, unused OTP
      const results = await db
        .select()
        .from(otpCodes)
        .where(
          and(
            eq(otpCodes.email, email),
            eq(otpCodes.code, code),
            eq(otpCodes.used, false),
            gt(otpCodes.expiresAt, new Date())
          )
        )
        .limit(1);

      if (results.length === 0) {
        res.status(401).json({ error: "Invalid or expired code" });
        return;
      }

      // Mark OTP as used
      await db
        .update(otpCodes)
        .set({ used: true })
        .where(eq(otpCodes.id, results[0].id));

      // Get or create user
      const userResults = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (userResults.length === 0) {
        res.status(500).json({ error: "User not found" });
        return;
      }

      const user = userResults[0];
      const token = signSession(user.id, user.email);

      res.cookie(SESSION_COOKIE_NAME, token, sessionCookieOptions());
      res.json({ user: { id: user.id, email: user.email }, token });
    } catch (err) {
      console.error("Verify OTP error:", err);
      res.status(500).json({ error: "Failed to verify code" });
    }
  });

  // Logout
  router.post("/logout", (_req, res) => {
    res.clearCookie(SESSION_COOKIE_NAME, sessionCookieOptions());
    res.json({ message: "Logged out" });
  });

  // Get current user
  router.get("/me", (req, res) => {
    try {
      const token =
        req.cookies?.[SESSION_COOKIE_NAME] ||
        req.headers.authorization?.replace("Bearer ", "");

      if (!token) {
        res.status(401).json({ error: "Not authenticated" });
        return;
      }

      const payload = verifySession(token);
      res.json({ user: { id: payload.sub, email: payload.email } });
    } catch {
      res.status(401).json({ error: "Not authenticated" });
    }
  });

  return router;
}
