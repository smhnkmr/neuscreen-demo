import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../src/app.js";
import { APP_URL, client } from "./helpers/fixtures.js";

// config/env.ts reads EXTENSION_ID at import time; set it before the app loads.
const EXTENSION_ORIGIN = vi.hoisted(() => {
  process.env.EXTENSION_ID = "abcdefghijklmnopabcdefghijklmnop";
  return `chrome-extension://${process.env.EXTENSION_ID}`;
});

const NOT_ALLOWED = "https://not-allowed.example";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CORS origin check", () => {
  it("refuses a request from a non-allowed origin with a 403, not a 500", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await client().get("/api/recordings").set("Origin", NOT_ALLOWED);

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Origin not allowed" });
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    // Not treated as a server error: the global error handler (which logs and
    // sits behind the Sentry handler) is never reached.
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("refuses a preflight from a non-allowed origin with a 403", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const res = await request(app)
      .options("/api/recordings")
      .set("Origin", NOT_ALLOWED)
      .set("Access-Control-Request-Method", "POST");

    expect(res.status).toBe(403);
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it("still allows the web app origin", async () => {
    const res = await client().get("/health").set("Origin", APP_URL);

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(APP_URL);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("still allows the extension origin", async () => {
    const res = await client().get("/health").set("Origin", EXTENSION_ORIGIN);

    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(EXTENSION_ORIGIN);
  });

  it("still allows requests without an Origin header", async () => {
    const res = await client().get("/health");

    expect(res.status).toBe(200);
  });
});
