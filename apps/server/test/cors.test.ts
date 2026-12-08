import { beforeAll, beforeEach, afterEach, describe, expect, it, vi, type MockInstance } from "vitest";
import type { Express, NextFunction, Request, Response } from "express";
import request from "supertest";

const EXTENSION_ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
const APP_ORIGIN = "http://localhost:3000"; // APP_URL in test/setup.ts
const EXTRA_ORIGIN = "https://staging.example.test";
const DISALLOWED_ORIGIN = "https://not-allowed.example";

// Stand-in for Sentry's Express error handler: records every error that would
// be reported to monitoring, then passes it on like the real one does.
const reported = vi.hoisted(() => [] as unknown[]);
vi.mock("@sentry/node", () => ({
  init: () => {},
  setupExpressErrorHandler: (app: Express) => {
    app.use((err: unknown, _req: Request, _res: Response, next: NextFunction) => {
      reported.push(err);
      next(err);
    });
  },
}));

let app: Express;
let consoleError: MockInstance;

beforeAll(async () => {
  // env.ts reads these at import time, so set them before loading the app.
  Object.assign(process.env, {
    EXTENSION_ID: "abcdefghijklmnopabcdefghijklmnop",
    ALLOWED_ORIGINS: EXTRA_ORIGIN,
    SENTRY_DSN: "https://public@sentry.example.test/1",
  });
  ({ app } = await import("../src/app.js"));
});

beforeEach(() => {
  reported.length = 0;
  consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  consoleError.mockRestore();
});

describe("CORS origin check", () => {
  it("refuses an API request from a disallowed origin with a 403, not a 500", async () => {
    const res = await request(app).get("/api/recordings").set("Origin", DISALLOWED_ORIGIN);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Origin not allowed" });
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("refuses a preflight from a disallowed origin with a 403", async () => {
    const res = await request(app)
      .options("/api/upload/init")
      .set("Origin", DISALLOWED_ORIGIN)
      .set("Access-Control-Request-Method", "POST");

    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("does not report a disallowed origin to monitoring or log it as an unhandled error", async () => {
    await request(app).get("/api/recordings").set("Origin", DISALLOWED_ORIGIN);

    expect(reported).toEqual([]);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it.each([APP_ORIGIN, EXTRA_ORIGIN, EXTENSION_ORIGIN])("still allows requests from %s", async (origin) => {
    const res = await request(app).get("/api/recordings").set("Origin", origin);

    // No auth header: the route itself answers 401, past the CORS check.
    expect(res.status).toBe(401);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("still allows requests without an Origin header", async () => {
    const res = await request(app).get("/health");

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
