import { beforeEach, describe, expect, it } from "vitest";
import { r2 } from "./helpers/fakes.js";
import { client, createUser, findRecording, newSlug, resetDb, seedRecording } from "./helpers/fixtures.js";

// The normal end-to-end flow (presign → thumbnail → context → complete) is
// covered by "runs the extension's presign → upload → complete flow" in
// upload.test.ts, which must keep passing unchanged.

beforeEach(resetDb);

const videoRequest = { filename: "recording.webm", size: 4096, mimeType: "video/webm" };

/** Presigns and uploads a video as `token`'s user; returns the issued slug. */
async function startUpload(token: string): Promise<string> {
  const res = await client(token).post("/api/upload/presigned", videoRequest);
  expect(res.status).toBe(200);
  r2.putViaPresignedUrl(res.body.presignedUrl, 3000);
  return res.body.slug;
}

describe("upload ownership", () => {
  it("does not let another user presign thumbnail or context uploads for a slug", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const inFlight = await startUpload(alice.token);
    const published = (await seedRecording(alice.id)).slug;
    const presignedBefore = r2.presigned.length;

    for (const slug of [inFlight, published, newSlug()]) {
      for (const path of ["presigned-thumbnail", "presigned-context"]) {
        const res = await client(bob.token).post(`/api/upload/${path}`, { slug, size: 100 });
        expect(res.status, `${path} ${slug}`).toBe(404);
        expect(res.body).toEqual({ error: "Upload not found" });
      }
    }
    expect(r2.presigned).toHaveLength(presignedBefore);

    // The owner can, but only while the upload is in progress.
    expect((await client(alice.token).post("/api/upload/presigned-thumbnail", { slug: inFlight, size: 100 })).status).toBe(200);
    expect((await client(alice.token).post("/api/upload/presigned-context", { slug: inFlight, size: 100 })).status).toBe(200);
    expect((await client(alice.token).post("/api/upload/presigned-thumbnail", { slug: published, size: 100 })).status).toBe(404);
  });

  it("does not let another user complete a slug", async () => {
    const alice = await createUser();
    const bob = await createUser();
    const slug = await startUpload(alice.token);

    const hijack = await client(bob.token).post("/api/upload/complete", { slug, fileSize: 4096 });
    expect(hijack.status).toBe(404);
    expect(await findRecording(slug)).toMatchObject({ userId: alice.id, status: "uploading" });

    const own = await client(alice.token).post("/api/upload/complete", { slug, fileSize: 4096 });
    expect(own.status).toBe(200);
    expect(await findRecording(slug)).toMatchObject({ userId: alice.id, status: "ready" });

    // Completing twice, or completing a slug that was never issued, fails.
    expect((await client(alice.token).post("/api/upload/complete", { slug, fileSize: 4096 })).status).toBe(404);
    expect((await client(alice.token).post("/api/upload/complete", { slug: newSlug(), fileSize: 4096 })).status).toBe(404);
  });

  it("ignores client-supplied storage keys and derives them from the slug", async () => {
    const alice = await createUser();
    const victim = await createUser();
    const victimSlug = newSlug();
    await seedRecording(victim.id, { slug: victimSlug, contextKey: `${victimSlug}-context.json` });
    r2.objects.set(`${victimSlug}-context.json`, { body: "{}", size: 2 });
    r2.objects.set(`${victimSlug}-thumb.jpg`, { body: "", size: 1 });

    const slug = await startUpload(alice.token);
    const complete = await client(alice.token).post("/api/upload/complete", {
      slug,
      fileSize: 4096,
      thumbnailKey: `${victimSlug}-thumb.jpg`,
      contextKey: `${victimSlug}-context.json`,
    });
    expect(complete.status).toBe(200);
    expect(await findRecording(slug)).toMatchObject({
      thumbnailKey: `${slug}-thumb.jpg`,
      contextKey: `${slug}-context.json`,
    });

    expect((await client(alice.token).delete(`/api/recordings/${slug}`)).status).toBe(200);
    expect(r2.deleted).not.toContain(`${victimSlug}-context.json`);
    expect(r2.deleted).not.toContain(`${victimSlug}-thumb.jpg`);
    expect(r2.objects.has(`${victimSlug}-context.json`)).toBe(true);
  });

  it("leaves the optional keys empty when the client skipped those uploads", async () => {
    const alice = await createUser();
    const slug = await startUpload(alice.token);

    expect((await client(alice.token).post("/api/upload/complete", { slug, fileSize: 4096 })).status).toBe(200);
    expect(await findRecording(slug)).toMatchObject({ thumbnailKey: null, contextKey: null });
  });

  it("deletes only the slug-derived context file, even for a row that stored another key", async () => {
    const alice = await createUser();
    const slug = newSlug();
    await seedRecording(alice.id, { slug, contextKey: "someone-elses-file.json" });

    expect((await client(alice.token).delete(`/api/recordings/${slug}`)).status).toBe(200);
    expect(r2.deleted).toContain(`${slug}-context.json`);
    expect(r2.deleted).not.toContain("someone-elses-file.json");
  });

  it("keeps an in-progress upload out of the public viewer and the owner's list until it completes", async () => {
    const alice = await createUser();
    const slug = await startUpload(alice.token);
    const api = client(alice.token);

    expect((await client().get(`/api/recordings/r/${slug}`)).status).toBe(404);
    expect((await client().post(`/api/recordings/r/${slug}/watch`, { watchDurationMs: 1000 })).status).toBe(404);
    expect((await api.get("/api/recordings")).body.recordings).toEqual([]);
    expect((await api.patch(`/api/recordings/${slug}`, { title: "Early" })).status).toBe(404);
    expect((await api.delete(`/api/recordings/${slug}`)).status).toBe(404);

    expect((await api.post("/api/upload/complete", { slug, fileSize: 4096 })).status).toBe(200);

    expect((await client().get(`/api/recordings/r/${slug}`)).status).toBe(200);
    expect((await api.get("/api/recordings")).body.recordings.map((r: { slug: string }) => r.slug)).toEqual([slug]);
  });
});
