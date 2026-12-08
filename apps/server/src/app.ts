import * as Sentry from "@sentry/node";
import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { uploadRouter } from "./routes/upload.js";
import { recordingsRouter } from "./routes/recordings.js";
import { authRouter } from "./routes/auth.js";
import { adminRouter } from "./routes/admin.js";
import { feedbackRouter } from "./routes/feedback.js";
import { db } from "./config/db.js";

// Initialize Sentry
if (env.sentryDsn) {
  Sentry.init({
    dsn: env.sentryDsn,
    environment: env.nodeEnv,
    tracesSampleRate: env.isProduction ? 0.2 : 1.0,
  });
}

export const app = express();

// Trust proxy — required behind reverse proxies (Render, Cloudflare) for rate limiting and IP detection
app.set("trust proxy", 1);

// Request logging — only use pino-pretty in dev if installed
function getPinoTransport() {
  if (env.isProduction) return undefined;
  try {
    require.resolve("pino-pretty");
    return { target: "pino-pretty" };
  } catch {
    return undefined;
  }
}

app.use(
  pinoHttp({
    level: env.isProduction ? "info" : "debug",
    transport: getPinoTransport(),
    redact: ["req.headers.authorization", "req.headers.cookie"],
  })
);

// Security headers with CSP
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", env.r2.publicUrl || ""].filter(Boolean),
        mediaSrc: ["'self'", env.r2.publicUrl || ""].filter(Boolean),
        connectSrc: ["'self'", env.appUrl],
      },
    },
  })
);

// Cookie parser
app.use(cookieParser());

// CORS — restrict to known origins
class CorsOriginError extends Error {}

const allowedOrigins: string[] = [env.appUrl];
if (env.allowedOrigins) {
  allowedOrigins.push(...env.allowedOrigins.split(",").map((o) => o.trim()));
}

app.use(
  cors({
    origin(origin, callback) {
      // Allow requests with no origin (server-to-server, curl)
      // Allow the specific chrome extension origin (authenticated via Bearer token)
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        (env.extensionId && origin === `chrome-extension://${env.extensionId}`)
      ) {
        callback(null, true);
      } else {
        callback(new CorsOriginError("Not allowed by CORS"));
      }
    },
    credentials: true,
  })
);

// A disallowed origin is a client refusal, not a server error: answer it here
// so it never reaches Sentry or the global 500 handler.
app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
  if (err instanceof CorsOriginError) {
    res.status(403).json({ error: "Origin not allowed" });
    return;
  }
  next(err);
});

// Body parser with size cap
app.use(express.json({ limit: "16kb" }));

// Health check — before rate limiter
// Avoid querying the DB here; Render pings this every ~30s which keeps
// Neon compute alive and burns credits even when there are no real users.
app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

// Global rate limiter — 100 req / 15 min per IP
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    standardHeaders: true,
    legacyHeaders: false,
  })
);

// Rate limit for upload endpoints — 20 req / 15 min
const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Upload rate limit reached. Please wait before uploading again." },
});

// OTP rate limiter — 5 req / 15 min per IP
const otpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many OTP requests. Please wait before trying again." },
});

// Verify OTP rate limiter — 5 attempts / 10 min per email+IP
const verifyOtpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => `${req.body?.email || 'unknown'}:${ipKeyGenerator(req.ip ?? '')}`,
  message: { error: 'Too many verification attempts. Please wait before trying again.' },
});

app.use("/api/auth", authRouter(otpLimiter, verifyOtpLimiter));
app.use("/api/upload", uploadLimiter, uploadRouter);
// Transcribe rate limiter — 10 req / 15 min per IP
const transcribeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Transcription rate limit reached. Please wait before trying again." },
});

app.post("/api/recordings/:slug/transcribe", transcribeLimiter);
app.use("/api/recordings", recordingsRouter);
app.use("/api/admin", adminRouter);
app.use("/api/feedback", feedbackRouter);

// Sentry error handler (must be before custom error handler)
if (env.sentryDsn) {
  Sentry.setupExpressErrorHandler(app);
}

// Global error handler
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error("Unhandled error:", err);
  res.status(500).json({
    error: env.isProduction ? "Internal server error" : err.message,
  });
});
