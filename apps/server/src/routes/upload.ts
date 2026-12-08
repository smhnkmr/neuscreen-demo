import { Router } from "express";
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
import { env } from "../config/env.js";

export const uploadRouter = Router();

// Get presigned URL for upload
uploadRouter.post("/presigned", requireAuth, validateBody(presignedSchema), async (req, res) => {
  try {
    const { size, mimeType } = req.body;

    const slug = await generateUniqueSlug();
    const storageKey = `${slug}.webm`;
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
    const thumbnailKey = `${slug}-thumb.jpg`;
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
    const contextKey = `${slug}-context.json`;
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

    const storageKey = `${slug}.webm`;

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

    await db.insert(recordings).values({
      slug,
      title: title || `Recording ${new Date().toLocaleDateString()}`,
      storageKey,
      fileSize: verifiedSize,
      duration: duration || null,
      status: "ready",
      userId: req.user!.id,
      thumbnailKey: thumbnailKey || null,
      contextKey: contextKey || null,
    });

    const viewUrl = `${env.appUrl}/v/${slug}`;

    res.json({ viewUrl, slug });
  } catch (err) {
    console.error("Upload complete error:", err);
    res.status(500).json({ error: "Failed to finalize upload" });
  }
});
