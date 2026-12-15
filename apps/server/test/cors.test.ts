import { describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/node";
import type { ErrorEvent } from "@sentry/node";
import request from "supertest";
import { app } from "../src/app.js";
import { APP_URL, client } from "./helpers/fixtures.js";

const EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";

// Runs before the app (and config/env.ts) is imported: turn on the Sentry
// error handler and the extension origin for this file only.
const sentryEvents = vi.hoisted(() => {
  process.env.SENTRY_DSN = "https://public@o0.ingest.sentry.io/0";
  process.env.EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";
  return [] as ErrorEvent[];
});

// Real Sentry, but every event is captured here and dropped before sending.
vi.mock("@sentry/node", async (importOriginal) => {
  const Sentry = await importOriginal<typeof import("@sentry/node")>();
  return {
    ...Sentry,
    init: (options: Parameters<typeof Sentry.init>[0]) =>
      Sentry.init({
        ...options,
        defaultIntegrations: false,
        beforeSend(event) {
          sentryEvents.push(event);
          return null;
        },
      }),
  };
});

describe("CORS origin check", () => {
  it("refuses a disallowed origin with a 4xx and reports nothing to monitoring", async () => {
    sentryEvents.length = 0;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await client().get("/api/recordings").set("Origin", "https://not-allowed.example");
    await Sentry.flush(1000);

    expect(sentryEvents).toHaveLength(0);
    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Origin not allowed" });
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it("refuses a disallowed origin on a preflight request too", async () => {
    const res = await request(app)
      .options("/api/recordings")
      .set("X-Forwarded-For", "10.250.0.1")
      .set("Origin", "https://not-allowed.example")
      .set("Access-Control-Request-Method", "POST");

    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("still serves the web app origin with CORS headers", async () => {
    const res = await client().get("/api/recordings").set("Origin", APP_URL);

    expect(res.status).toBe(401);
    expect(res.headers["access-control-allow-origin"]).toBe(APP_URL);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("still serves the extension origin with CORS headers", async () => {
    const origin = `chrome-extension://${EXTENSION_ID}`;
    const res = await client().get("/api/recordings").set("Origin", origin);

    expect(res.status).toBe(401);
    expect(res.headers["access-control-allow-origin"]).toBe(origin);
  });

  it("still serves requests without an Origin header", async () => {
    const res = await client().get("/health");

    expect(res.status).toBe(200);
  });
});
