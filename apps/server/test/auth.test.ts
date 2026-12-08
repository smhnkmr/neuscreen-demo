import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { otpCodes, users } from "../src/db/schema.js";
import { verifySession } from "../src/services/auth.js";
import { email } from "./helpers/fakes.js";
import { client, createUser, db, resetDb } from "./helpers/fixtures.js";

beforeEach(resetDb);

async function requestCode(address: string) {
  const res = await client().post("/api/auth/request-otp", { email: address });
  expect(res.status).toBe(200);
  return email.outbox.at(-1)!.code;
}

describe("POST /api/auth/request-otp", () => {
  it("creates the user and emails a 6-digit code to the normalised address", async () => {
    const res = await client().post("/api/auth/request-otp", { email: "Alice@Example.COM" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Verification code sent" });
    expect(email.outbox).toEqual([{ to: "alice@example.com", code: expect.stringMatching(/^\d{6}$/) }]);

    const stored = await db.select().from(users).where(eq(users.email, "alice@example.com"));
    expect(stored).toHaveLength(1);
  });

  it("rejects an invalid email without sending anything", async () => {
    const res = await client().post("/api/auth/request-otp", { email: "not-an-email" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Validation failed");
    expect(email.outbox).toHaveLength(0);
  });
});

describe("POST /api/auth/verify-otp", () => {
  it("exchanges a valid code for a session token and an httpOnly cookie", async () => {
    const code = await requestCode("bob@example.com");
    const [bob] = await db.select().from(users).where(eq(users.email, "bob@example.com"));

    const res = await client().post("/api/auth/verify-otp", { email: "bob@example.com", code });

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({ id: bob.id, email: "bob@example.com" });
    expect(verifySession(res.body.token)).toMatchObject({ sub: bob.id, email: "bob@example.com" });
    const cookies = ([] as string[]).concat(res.headers["set-cookie"] ?? []);
    expect(cookies.find((c) => c.startsWith("session="))).toMatch(/HttpOnly/);
  });

  it("rejects a wrong code and an expired code", async () => {
    const code = await requestCode("carol@example.com");
    const wrong = code === "111111" ? "222222" : "111111";

    const wrongRes = await client().post("/api/auth/verify-otp", { email: "carol@example.com", code: wrong });
    expect(wrongRes.status).toBe(401);
    expect(wrongRes.body).toEqual({ error: "Invalid or expired code" });

    await db.insert(otpCodes).values({
      email: "carol@example.com",
      code: "654321",
      expiresAt: new Date(Date.now() - 1000),
    });
    const expiredRes = await client().post("/api/auth/verify-otp", { email: "carol@example.com", code: "654321" });
    expect(expiredRes.status).toBe(401);
  });

  it("accepts each code only once", async () => {
    const code = await requestCode("dave@example.com");
    const api = client();

    expect((await api.post("/api/auth/verify-otp", { email: "dave@example.com", code })).status).toBe(200);
    expect((await api.post("/api/auth/verify-otp", { email: "dave@example.com", code })).status).toBe(401);
  });
});

describe("GET /api/auth/me", () => {
  it("resolves the session from a bearer token or the session cookie, and rejects anything else", async () => {
    const user = await createUser("erin@example.com");
    const expected = { user: { id: user.id, email: "erin@example.com" } };

    const viaBearer = await client(user.token).get("/api/auth/me");
    expect(viaBearer.status).toBe(200);
    expect(viaBearer.body).toEqual(expected);

    const viaCookie = await client().get("/api/auth/me").set("Cookie", `session=${user.token}`);
    expect(viaCookie.status).toBe(200);
    expect(viaCookie.body).toEqual(expected);

    expect((await client().get("/api/auth/me")).status).toBe(401);
    expect((await client("not-a-jwt").get("/api/auth/me")).status).toBe(401);
  });
});
