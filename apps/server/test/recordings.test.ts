import { beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { recordingViews } from "../src/db/schema.js";
import { wordsToVtt } from "../src/services/vtt.js";
import { deepgram, r2, summarizer } from "./helpers/fakes.js";
import {
  PUBLIC_MEDIA_URL,
  client,
  createUser,
  db,
  findRecording,
  newSlug,
  resetDb,
  seedRecording,
} from "./helpers/fixtures.js";

beforeEach(resetDb);

describe("GET /api/recordings/r/:slug (public viewer)", () => {
  it("returns the recording's public metadata without authentication", async () => {
    const owner = await createUser();
    const rec = await seedRecording(owner.id, {
      title: "Checkout bug",
      duration: 42,
      summary: "User clicks pay; nothing happens.",
      thumbnailKey: "abc-thumb.jpg",
      contextKey: "abc-context.json",
    });

    const res = await client().get(`/api/recordings/r/${rec.slug}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      slug: rec.slug,
      title: "Checkout bug",
      duration: 42,
      videoUrl: `${PUBLIC_MEDIA_URL}/${rec.slug}.webm`,
      thumbnailUrl: `${PUBLIC_MEDIA_URL}/abc-thumb.jpg`,
      contextUrl: `${PUBLIC_MEDIA_URL}/abc-context.json`,
      status: "ready",
      transcriptionStatus: null,
      summary: "User clicks pay; nothing happens.",
      vttUrl: null,
      createdAt: rec.createdAt.toISOString(),
    });
  });

  it("returns 400 for a malformed slug and 404 for an unknown one", async () => {
    expect((await client().get("/api/recordings/r/abc")).status).toBe(400);
    expect((await client().get("/api/recordings/r/Unknown1")).status).toBe(404);
  });
});

describe("GET /api/recordings/r/:slug view counting", () => {
  // View inserts are fire-and-forget. Open the recording from one more,
  // anonymous client and wait for that row: the earlier requests' inserts were
  // issued before it, so they have landed by then too.
  async function viewCountAfterSentinel(recordingId: string, slug: string): Promise<number> {
    const sentinel = client();
    expect((await sentinel.get(`/api/recordings/r/${slug}`)).status).toBe(200);
    await vi.waitFor(async () => {
      const rows = await db.select().from(recordingViews).where(eq(recordingViews.viewerIp, sentinel.ip));
      expect(rows).toHaveLength(1);
    });
    const rows = await db.select().from(recordingViews).where(eq(recordingViews.recordingId, recordingId));
    return rows.length - 1;
  }

  it("counts another person opening the recording, signed in or not", async () => {
    const owner = await createUser();
    const teammate = await createUser();
    const rec = await seedRecording(owner.id);

    expect((await client().get(`/api/recordings/r/${rec.slug}`)).status).toBe(200);
    expect((await client(teammate.token).get(`/api/recordings/r/${rec.slug}`)).status).toBe(200);

    expect(await viewCountAfterSentinel(rec.id, rec.slug)).toBe(2);
  });

  it("does not count the owner opening their own recording", async () => {
    const owner = await createUser();
    const rec = await seedRecording(owner.id);
    const ownerClient = client(owner.token);

    for (let i = 0; i < 3; i++) {
      expect((await ownerClient.get(`/api/recordings/r/${rec.slug}`)).status).toBe(200);
    }

    expect(await viewCountAfterSentinel(rec.id, rec.slug)).toBe(0);
  });

  it("does not count the viewer's status polls while the transcript is being generated", async () => {
    const owner = await createUser();
    const rec = await seedRecording(owner.id, { transcriptionStatus: "processing" });
    const viewer = client();

    expect((await viewer.get(`/api/recordings/r/${rec.slug}`)).status).toBe(200);
    for (let i = 0; i < 5; i++) {
      const poll = await viewer.get(`/api/recordings/r/${rec.slug}?poll=1`);
      expect(poll.status).toBe(200);
      expect(poll.body.transcriptionStatus).toBe("processing");
    }

    expect(await viewCountAfterSentinel(rec.id, rec.slug)).toBe(1);
  });
});

describe("GET /api/recordings (owner's list)", () => {
  it("lists only the caller's recordings, newest first, with view counts", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const older = await seedRecording(alice.id, { createdAt: new Date("2026-01-01T00:00:00Z") });
    const newer = await seedRecording(alice.id, {
      createdAt: new Date("2026-02-01T00:00:00Z"),
      thumbnailKey: "newer-thumb.jpg",
    });
    await seedRecording(bob.id);
    await db.insert(recordingViews).values([{ recordingId: newer.id }, { recordingId: newer.id }]);

    const res = await client(alice.token).get("/api/recordings");

    expect(res.status).toBe(200);
    expect(res.body.pagination).toEqual({ limit: 50, offset: 0 });
    expect(res.body.recordings.map((r: { slug: string }) => r.slug)).toEqual([newer.slug, older.slug]);
    expect(res.body.recordings[0]).toMatchObject({
      id: newer.id,
      status: "ready",
      videoUrl: `${PUBLIC_MEDIA_URL}/${newer.slug}.webm`,
      thumbnailUrl: `${PUBLIC_MEDIA_URL}/newer-thumb.jpg`,
      createdAt: "2026-02-01T00:00:00.000Z",
      viewCount: 2,
    });
    expect(res.body.recordings[1]).toMatchObject({ thumbnailUrl: null, viewCount: 0 });
  });

  it("requires authentication and clamps pagination", async () => {
    expect((await client().get("/api/recordings")).status).toBe(401);

    const user = await createUser();
    const res = await client(user.token).get("/api/recordings?limit=1000&offset=-5");
    expect(res.body.pagination).toEqual({ limit: 100, offset: 0 });
  });
});

describe("PATCH /api/recordings/:slug (rename)", () => {
  it("renames the caller's recording, trimming whitespace", async () => {
    const owner = await createUser();
    const rec = await seedRecording(owner.id);

    const res = await client(owner.token).patch(`/api/recordings/${rec.slug}`, { title: "  Login flow  " });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ slug: rec.slug, title: "Login flow" });
    expect((await findRecording(rec.slug)).title).toBe("Login flow");
  });

  it("will not rename someone else's recording or accept an empty title", async () => {
    const owner = await createUser();
    const other = await createUser();
    const rec = await seedRecording(owner.id, { title: "Original" });

    expect((await client(other.token).patch(`/api/recordings/${rec.slug}`, { title: "Hijacked" })).status).toBe(404);
    expect((await client(owner.token).patch(`/api/recordings/${rec.slug}`, { title: "" })).status).toBe(400);
    expect((await findRecording(rec.slug)).title).toBe("Original");
  });
});

describe("DELETE /api/recordings/:slug", () => {
  it("deletes the caller's recording and its stored video, context and transcript", async () => {
    const owner = await createUser();
    const slug = newSlug();
    const rec = await seedRecording(owner.id, {
      slug,
      contextKey: `${slug}-context.json`,
      transcriptionStatus: "completed",
    });

    const res = await client(owner.token).delete(`/api/recordings/${rec.slug}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: "Recording deleted" });
    expect(await findRecording(rec.slug)).toBeUndefined();
    expect(r2.deleted).toEqual(
      expect.arrayContaining([`${rec.slug}.webm`, `${rec.slug}-context.json`, `${rec.slug}.vtt`])
    );
  });

  it("returns 404 for someone else's recording and leaves it in place", async () => {
    const owner = await createUser();
    const other = await createUser();
    const rec = await seedRecording(owner.id);

    expect((await client(other.token).delete(`/api/recordings/${rec.slug}`)).status).toBe(404);
    expect(await findRecording(rec.slug)).toBeDefined();
    expect(r2.deleted).toHaveLength(0);
  });
});

describe("POST /api/recordings/:slug/transcribe", () => {
  const words = [
    { word: "Click", start: 0.5, end: 0.75 },
    { word: "checkout", start: 1, end: 1.5 },
  ];

  it("transcribes in the background, stores the VTT and summary, and replaces a default title", async () => {
    const owner = await createUser();
    const rec = await seedRecording(owner.id, { title: "Recording 3/14/2026" });
    deepgram.result = { words, text: "Click checkout" };
    summarizer.result = { title: "Checkout button does nothing", summary: "The user clicks checkout." };

    const res = await client(owner.token).post(`/api/recordings/${rec.slug}/transcribe`);

    expect(res.status).toBe(202);
    expect(res.body).toEqual({ transcriptionStatus: "processing" });

    await vi.waitFor(async () => {
      expect((await findRecording(rec.slug)).transcriptionStatus).toBe("completed");
    });
    expect(await findRecording(rec.slug)).toMatchObject({
      title: "Checkout button does nothing",
      summary: "The user clicks checkout.",
    });
    expect(deepgram.calls).toEqual([`${PUBLIC_MEDIA_URL}/${rec.slug}.webm`]);
    expect(summarizer.calls).toEqual([{ transcript: "Click checkout", context: undefined }]);
    expect(r2.objects.get(`${rec.slug}.vtt`)).toMatchObject({
      body: wordsToVtt(words),
      contentType: "text/vtt",
    });

    const viewer = await client().get(`/api/recordings/r/${rec.slug}`);
    expect(viewer.body.vttUrl).toBe(`${PUBLIC_MEDIA_URL}/${rec.slug}.vtt`);
  });

  it("keeps a title the user chose", async () => {
    const owner = await createUser();
    const rec = await seedRecording(owner.id, { title: "My own title" });
    deepgram.result = { words, text: "Click checkout" };

    await client(owner.token).post(`/api/recordings/${rec.slug}/transcribe`);

    await vi.waitFor(async () => {
      expect((await findRecording(rec.slug)).transcriptionStatus).toBe("completed");
    });
    expect((await findRecording(rec.slug)).title).toBe("My own title");
  });

  it("marks the transcription failed when the speech-to-text call throws", async () => {
    const owner = await createUser();
    const rec = await seedRecording(owner.id);
    deepgram.error = new Error("deepgram unavailable");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect((await client(owner.token).post(`/api/recordings/${rec.slug}/transcribe`)).status).toBe(202);

    await vi.waitFor(async () => {
      expect((await findRecording(rec.slug)).transcriptionStatus).toBe("failed");
    });
    expect(r2.objects.has(`${rec.slug}.vtt`)).toBe(false);
    expect(consoleError).toHaveBeenCalledWith("Transcribe error:", deepgram.error);
    consoleError.mockRestore();
  });

  it("refuses other users' recordings, recordings that are not ready, and completed transcriptions", async () => {
    const owner = await createUser();
    const other = await createUser();
    const ready = await seedRecording(owner.id);
    const notReady = await seedRecording(owner.id, { status: "failed" });
    const done = await seedRecording(owner.id, { transcriptionStatus: "completed" });
    const api = client(owner.token);

    expect((await client(other.token).post(`/api/recordings/${ready.slug}/transcribe`)).status).toBe(404);

    const notReadyRes = await api.post(`/api/recordings/${notReady.slug}/transcribe`);
    expect(notReadyRes.status).toBe(400);
    expect(notReadyRes.body.error).toBe("Recording is not ready");

    const doneRes = await api.post(`/api/recordings/${done.slug}/transcribe`);
    expect(doneRes.status).toBe(400);
    expect(doneRes.body.error).toBe("Transcription already completed");

    expect(deepgram.calls).toHaveLength(0);
  });
});
