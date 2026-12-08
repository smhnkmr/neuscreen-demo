import { Router } from "express";
import { and, eq, sql } from "drizzle-orm";
import { validateBody } from "../middleware/validate.js";
import { requireAuth } from "../middleware/requireAuth.js";
import {
  presignedSchema,
  completeSchema,
  presignedThumbnailSchema,
  presignedContextSchema,
  MAX_FILE_SIZE,
} from "../schemas/upload.js";
import { db } from "../config/db.js";
import { recordings } from "../db/schema.js";
import { generateUniqueSlug } from "../services/slug.js";
import { getPresignedPutUrl, headObject, deleteObject } from "../services/r2.js";
import * as keys from "../services/storageKeys.js";
import { env } from "../config/env.js";

export const uploadRouter = Router();

// A slug is reserved for the user who requested it by an "uploading" row
// created in /presigned. Only that user can presign its thumbnail/context or
// complete it, and only while the upload is still in progress.
async function findPendingUpload(slug: string, userId: string) {
  const [row] = await db
    .select({ id: recordings.id })
    .from(recordings)
    .where(
      and(eq(recordings.slug, slug), eq(recordings.userId, userId), eq(recordings.status, "uploading"))
    )
    .limit(1);
  return row;
}

// Get presigned URL for upload
uploadRouter.post("/presigned", requireAuth, validateBody(presignedSchema), async (req, res) => {
  try {
    const { size, mimeType } = req.body;

    const slug = await generateUniqueSlug();
    const storageKey = keys.videoKey(slug);

    // Reserve the slug for this user. Recordings routes ignore "uploading"
    // rows, so nothing is visible until /complete marks it ready.
    await db.insert(recordings).values({
      slug,
      storageKey,
      fileSize: size,
      status: "uploading",
      userId: req.user!.id,
    });

    const presignedUrl = await getPresignedPutUrl(storageKey, mimeType, size);

    res.json({ presignedUrl, slug });
  } catch (err) {
    console.error("Presigned URL error:", err);
    res.status(500).json({ error: "Failed to generate upload URL" });
  }
});

// Get presigned URL for thumbnail upload
uploadRouter.post("/presigned-thumbnail", requireAuth, validateBody(presignedThumbnailSchema), async (req, res) => {
  try {
    const { slug, size } = req.body;
    if (!(await findPendingUpload(slug, req.user!.id))) {
      res.status(404).json({ error: "Upload not found" });
      return;
    }

    const thumbnailKey = keys.thumbnailKey(slug);
    const presignedUrl = await getPresignedPutUrl(thumbnailKey, "image/jpeg", size);

    res.json({ presignedUrl, thumbnailKey });
  } catch (err) {
    console.error("Thumbnail presigned URL error:", err);
    res.status(500).json({ error: "Failed to generate thumbnail upload URL" });
  }
});

// Get presigned URL for context JSON upload
uploadRouter.post("/presigned-context", requireAuth, validateBody(presignedContextSchema), async (req, res) => {
  try {
    const { slug, size } = req.body;
    if (!(await findPendingUpload(slug, req.user!.id))) {
      res.status(404).json({ error: "Upload not found" });
      return;
    }

    const contextKey = keys.contextKey(slug);
    const presignedUrl = await getPresignedPutUrl(contextKey, "application/json", size);

    res.json({ presignedUrl, contextKey });
  } catch (err) {
    console.error("Context presigned URL error:", err);
    res.status(500).json({ error: "Failed to generate context upload URL" });
  }
});

// Confirm upload complete
uploadRouter.post("/complete", requireAuth, validateBody(completeSchema), async (req, res) => {
  try {
    const { slug, duration, fileSize, title, thumbnailKey, contextKey } = req.body;

    const pending = await findPendingUpload(slug, req.user!.id);
    if (!pending) {
      res.status(404).json({ error: "Upload not found" });
      return;
    }

    const storageKey = keys.videoKey(slug);

    // Verify file exists in R2, check size, and use actual size for DB
    let verifiedSize = fileSize;
    try {
      const head = await headObject(storageKey);
      const actualSize = head.ContentLength ?? 0;
      if (actualSize > MAX_FILE_SIZE) {
        await deleteObject(storageKey);
        res.status(400).json({ error: "Uploaded file exceeds maximum size" });
        return;
      }
      verifiedSize = actualSize;
    } catch (headErr: any) {
      if (headErr?.name === "NotFound" || headErr?.$metadata?.httpStatusCode === 404) {
        res.status(400).json({ error: "Upload not found. Please try uploading again." });
        return;
      }
      // Log but don't block — the file might still be propagating
      console.warn("HeadObject check failed, proceeding:", headErr?.message);
    }

    // The client's thumbnailKey/contextKey only say whether those optional
    // uploads happened (the extension echoes back the key it was given).
    // Their values are ignored: stored keys are always derived from the slug.
    const completed = await db
      .update(recordings)
      .set({
        title: title || `Recording ${new Date().toLocaleDateString()}`,
        fileSize: verifiedSize,
        duration: duration || null,
        status: "ready",
        thumbnailKey: thumbnailKey ? keys.thumbnailKey(slug) : null,
        contextKey: contextKey ? keys.contextKey(slug) : null,
        // created_at keeps meaning "completed at", as before slugs were reserved
        createdAt: sql`now()`,
      })
      .where(and(eq(recordings.id, pending.id), eq(recordings.status, "uploading")))
      .returning({ id: recordings.id });

    if (completed.length === 0) {
      // Completed by a concurrent request
      res.status(404).json({ error: "Upload not found" });
      return;
    }

    const viewUrl = `${env.appUrl}/v/${slug}`;

    res.json({ viewUrl, slug });
  } catch (err) {
    console.error("Upload complete error:", err);
    res.status(500).json({ error: "Failed to finalize upload" });
  }
});
