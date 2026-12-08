import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { app } from "../../src/app.js";
import { db } from "../../src/config/db.js";
import { recordings, users } from "../../src/db/schema.js";
import { signSession } from "../../src/services/auth.js";

export { db };

/** Matches R2_PUBLIC_URL / APP_URL in test/setup.ts. */
export const PUBLIC_MEDIA_URL = "https://media.example.test";
export const APP_URL = "http://localhost:3000";

export async function resetDb(): Promise<void> {
  await db.execute(sql`TRUNCATE recording_views, feedback, recordings, otp_codes, users CASCADE`);
}

let clientCount = 0;

/**
 * A supertest client with its own source IP. The app trusts one proxy hop, so
 * X-Forwarded-For becomes req.ip; giving each client a distinct address keeps
 * the per-IP in-memory rate limiters from carrying state between tests.
 */
export function client(token?: string) {
  clientCount += 1;
  const ip = `10.${(clientCount >> 16) & 255}.${(clientCount >> 8) & 255}.${clientCount & 255}`;
  const agent = request(app);
  const prep = (req: request.Test): request.Test => {
    req.set("X-Forwarded-For", ip);
    if (token) req.set("Authorization", `Bearer ${token}`);
    return req;
  };
  return {
    ip,
    get: (url: string) => prep(agent.get(url)),
    post: (url: string, body?: object) => {
      const req = prep(agent.post(url));
      return body === undefined ? req : req.send(body);
    },
    patch: (url: string, body: object) => prep(agent.patch(url)).send(body),
    delete: (url: string) => prep(agent.delete(url)),
  };
}

export async function createUser(email = `user-${randomUUID()}@example.com`) {
  const [user] = await db.insert(users).values({ email }).returning();
  return { ...user, token: signSession(user.id, user.email) };
}

/** A random slug in the same alphabet and length the server issues. */
export function newSlug(): string {
  return randomBytes(6).toString("base64url");
}

export async function seedRecording(
  userId: string,
  overrides: Partial<typeof recordings.$inferInsert> = {}
) {
  const slug = overrides.slug ?? newSlug();
  const [row] = await db
    .insert(recordings)
    .values({
      slug,
      title: "Seeded recording",
      storageKey: `${slug}.webm`,
      fileSize: 2048,
      status: "ready",
      userId,
      ...overrides,
    })
    .returning();
  return row;
}

export async function findRecording(slug: string) {
  const [row] = await db.select().from(recordings).where(eq(recordings.slug, slug));
  return row;
}
