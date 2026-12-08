import { Router } from "express";
import rateLimit from "express-rate-limit";
import { db } from "../config/db.js";
import { feedback } from "../db/schema.js";
import { requireAuth } from "../middleware/requireAuth.js";

export const feedbackRouter = Router();

const feedbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many feedback submissions. Please wait before trying again." },
});

feedbackRouter.post("/", requireAuth, feedbackLimiter, async (req, res) => {
  try {
    const { message, page } = req.body;

    if (!message || typeof message !== "string" || message.trim().length === 0) {
      res.status(400).json({ error: "Message is required" });
      return;
    }

    if (message.length > 5000) {
      res.status(400).json({ error: "Message must be 5000 characters or fewer" });
      return;
    }

    if (page !== undefined && typeof page !== "string") {
      res.status(400).json({ error: "Invalid page field" });
      return;
    }

    await db.insert(feedback).values({
      userId: req.user!.id,
      message: message.trim(),
      page: page || null,
      userAgent: req.headers["user-agent"] || null,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error("Failed to save feedback:", err);
    res.status(500).json({ error: "Failed to save feedback" });
  }
});
