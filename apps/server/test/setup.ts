import { beforeEach, vi } from "vitest";
import { resetFakes } from "./helpers/fakes.js";

// config/env.ts reads these at import time and throws if a required one is
// missing. Every value is a dummy: nothing in the test run reaches a real
// service. Optional integrations are blanked explicitly so a developer's shell
// environment (e.g. a global SENTRY_DSN) cannot leak in.
Object.assign(process.env, {
  NODE_ENV: "test",
  DATABASE_URL: "postgres://unused@localhost/neuscreen-test",
  JWT_SECRET: "test-only-jwt-secret-0123456789abcdef",
  RESEND_API_KEY: "re_test_unused",
  R2_ACCOUNT_ID: "test-account",
  R2_ACCESS_KEY_ID: "test-access-key",
  R2_SECRET_ACCESS_KEY: "test-secret-key",
  R2_BUCKET_NAME: "neuscreen-test",
  R2_PUBLIC_URL: "https://media.example.test",
  APP_URL: "http://localhost:3000",
  DEEPGRAM_API_KEY: "dg_test_unused",
  ANTHROPIC_API_KEY: "sk-ant-test-unused",
  ADMIN_API_KEY: "",
  ALLOWED_ORIGINS: "",
  EXTENSION_ID: "",
  SENTRY_DSN: "",
});

// Postgres: a fresh in-process PGlite per test file, built by replaying the
// real migrations in drizzle/, in place of the Neon HTTP driver.
vi.mock("../src/config/db.js", async () => {
  const { createTestDb } = await import("./helpers/test-db.js");
  return { db: await createTestDb() };
});

// External services: in-memory fakes (see helpers/fakes.ts). getPublicUrl is
// kept real so URL shapes are exercised as-is.
vi.mock("../src/services/r2.js", async (importOriginal) => {
  const { fakeR2 } = await import("./helpers/fakes.js");
  return { ...(await importOriginal<typeof import("../src/services/r2.js")>()), ...fakeR2 };
});
vi.mock("../src/services/email.js", async () => {
  const { sendOtpEmail } = await import("./helpers/fakes.js");
  return { sendOtpEmail };
});
vi.mock("../src/services/deepgram.js", async () => {
  const { transcribeUrl } = await import("./helpers/fakes.js");
  return { transcribeUrl };
});
vi.mock("../src/services/summary.js", async () => {
  const { generateSummaryAndTitle } = await import("./helpers/fakes.js");
  return { generateSummaryAndTitle };
});

// Request logging is irrelevant to the assertions and floods the output.
vi.mock("pino-http", () => ({
  pinoHttp: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));

beforeEach(() => {
  resetFakes();
});
