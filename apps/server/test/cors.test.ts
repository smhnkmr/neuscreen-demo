import { describe, expect, it, vi } from "vitest";

// Runs after test/setup.ts and before src/ is imported: turn on the monitoring
// hook and configure the extra allowed origins this file checks.
const monitoring = vi.hoisted(() => {
  Object.assign(process.env, {
    SENTRY_DSN: "https://public@sentry.example.test/1",
    ALLOWED_ORIGINS: "https://partner.example.test",
    EXTENSION_ID: "abcdefghijklmnopabcdefghijklmnop",
  });
  return { reported: [] as unknown[] };
});

// Stand-in for Sentry: records every error that reaches its Express handler.
vi.mock("@sentry/node", () => ({
  init: () => undefined,
  setupExpressErrorHandler: (app: { use: (fn: unknown) => void }) => {
    app.use((err: unknown, _req: unknown, _res: unknown, next: (e: unknown) => void) => {
      monitoring.reported.push(err);
      next(err);
    });
  },
}));

const { APP_URL, client } = await import("./helpers/fixtures.js");
const { default: request } = await import("supertest");
const { app } = await import("../src/app.js");

function preflight(origin: string, method: string) {
  return request(app)
    .options("/api/recordings")
    .set("Origin", origin)
    .set("Access-Control-Request-Method", method);
}

const EXTENSION_ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
const DISALLOWED_ORIGIN = "https://not-allowed.example";

describe("CORS origin check", () => {
  it("refuses a request from a disallowed origin with a 4xx, not a server error", async () => {
    monitoring.reported.length = 0;
    const res = await client().get("/api/recordings").set("Origin", DISALLOWED_ORIGIN);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Origin not allowed" });
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("does not report a disallowed-origin request to monitoring", async () => {
    monitoring.reported.length = 0;
    await client().get("/api/recordings").set("Origin", DISALLOWED_ORIGIN);
    await client().get("/health").set("Origin", DISALLOWED_ORIGIN);

    expect(monitoring.reported).toEqual([]);
  });

  it("refuses a preflight from a disallowed origin with a 4xx", async () => {
    const res = await preflight(DISALLOWED_ORIGIN, "GET");

    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it.each([
    ["the web app", APP_URL],
    ["an ALLOWED_ORIGINS entry", "https://partner.example.test"],
    ["the extension", EXTENSION_ORIGIN],
  ])("keeps allowing requests from %s", async (_name, origin) => {
    const res = await client().get("/health").set("Origin", origin);

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");

    const pre = await preflight(origin, "POST");
    expect(pre.status).toBe(204);
    expect(pre.headers["access-control-allow-origin"]).toBe(origin);
  });

  it("keeps allowing requests with no Origin header", async () => {
    const res = await client().get("/health");
    expect(res.status).toBe(200);
  });
});
