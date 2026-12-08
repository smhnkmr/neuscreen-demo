import { beforeEach, describe, expect, it } from "vitest";
import { MAX_FILE_SIZE } from "../src/schemas/upload.js";
import { r2 } from "./helpers/fakes.js";
import { APP_URL, PUBLIC_MEDIA_URL, client, createUser, findRecording, resetDb } from "./helpers/fixtures.js";

beforeEach(resetDb);

const videoRequest = { filename: "recording.webm", size: 4096, mimeType: "video/webm" };

describe("upload API", () => {
  it("requires a signed-in user on every step", async () => {
    const anon = client();
    for (const path of ["presigned", "presigned-thumbnail", "presigned-context", "complete"]) {
      const res = await anon.post(`/api/upload/${path}`, {});
      expect(res.status, path).toBe(401);
    }
  });

  it("validates presign requests", async () => {
    const { token } = await createUser();
    const api = client(token);

    const badRequests: [string, object][] = [
      ["presigned", { ...videoRequest, mimeType: "video/avi" }],
      ["presigned", { ...videoRequest, size: MAX_FILE_SIZE + 1 }],
      ["presigned-thumbnail", { slug: "abcd1234", size: 1024 * 1024 + 1 }],
      ["presigned-context", { slug: "abcd1234", size: 5 * 1024 * 1024 + 1 }],
      ["presigned-context", { slug: "../etc", size: 100 }],
    ];
    for (const [path, body] of badRequests) {
      const res = await api.post(`/api/upload/${path}`, body);
      expect(res.status, `${path} ${JSON.stringify(body)}`).toBe(400);
      expect(res.body.error).toBe("Validation failed");
    }
    expect(r2.presigned).toHaveLength(0);
  });

  it("runs the extension's presign → upload → complete flow end to end", async () => {
    const user = await createUser();
    const api = client(user.token);

    // 1. Video: the server picks the slug and the storage key.
    const presigned = await api.post("/api/upload/presigned", videoRequest);
    expect(presigned.status).toBe(200);
    const { slug, presignedUrl } = presigned.body;
    expect(slug).toMatch(/^[A-Za-z0-9_-]{8}$/);
    expect(r2.presigned.at(-1)).toEqual({ key: `${slug}.webm`, contentType: "video/webm", maxSize: 4096 });
    r2.putViaPresignedUrl(presignedUrl, 3000);

    // 2. Thumbnail and 3. context manifest, keyed off the same slug.
    const thumb = await api.post("/api/upload/presigned-thumbnail", { slug, size: 500 });
    expect(thumb.status).toBe(200);
    expect(thumb.body.thumbnailKey).toBe(`${slug}-thumb.jpg`);
    r2.putViaPresignedUrl(thumb.body.presignedUrl, 500);

    const ctx = await api.post("/api/upload/presigned-context", { slug, size: 800 });
    expect(ctx.status).toBe(200);
    expect(ctx.body.contextKey).toBe(`${slug}-context.json`);
    r2.putViaPresignedUrl(ctx.body.presignedUrl, 800);

    // 4. Complete, sending back exactly what the extension sends.
    const complete = await api.post("/api/upload/complete", {
      slug,
      fileSize: 4096,
      duration: 12,
      thumbnailKey: thumb.body.thumbnailKey,
      contextKey: ctx.body.contextKey,
    });
    expect(complete.status).toBe(200);
    expect(complete.body).toEqual({ slug, viewUrl: `${APP_URL}/v/${slug}` });

    const row = await findRecording(slug);
    expect(row).toMatchObject({
      userId: user.id,
      status: "ready",
      storageKey: `${slug}.webm`,
      fileSize: 3000, // size as stored in R2, not the client's claim
      duration: 12,
      thumbnailKey: `${slug}-thumb.jpg`,
      contextKey: `${slug}-context.json`,
    });
    expect(row.title).toMatch(/^Recording /);

    const viewer = await client().get(`/api/recordings/r/${slug}`);
    expect(viewer.status).toBe(200);
    expect(viewer.body).toMatchObject({
      slug,
      status: "ready",
      videoUrl: `${PUBLIC_MEDIA_URL}/${slug}.webm`,
      thumbnailUrl: `${PUBLIC_MEDIA_URL}/${slug}-thumb.jpg`,
      contextUrl: `${PUBLIC_MEDIA_URL}/${slug}-context.json`,
    });
  });

  it("refuses to complete when the video never reached storage", async () => {
    const { token } = await createUser();
    const api = client(token);
    const { slug } = (await api.post("/api/upload/presigned", videoRequest)).body;

    const res = await api.post("/api/upload/complete", { slug, fileSize: 4096 });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/Upload not found/);
    expect((await client().get(`/api/recordings/r/${slug}`)).status).toBe(404);
  });

  it("deletes and rejects an upload that exceeds the size limit", async () => {
    const { token } = await createUser();
    const api = client(token);
    const { slug, presignedUrl } = (await api.post("/api/upload/presigned", videoRequest)).body;
    r2.putViaPresignedUrl(presignedUrl, MAX_FILE_SIZE + 1);

    const res = await api.post("/api/upload/complete", { slug, fileSize: 4096 });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe("Uploaded file exceeds maximum size");
    expect(r2.deleted).toContain(`${slug}.webm`);
    expect(r2.objects.has(`${slug}.webm`)).toBe(false);
    expect((await client().get(`/api/recordings/r/${slug}`)).status).toBe(404);
  });
});
