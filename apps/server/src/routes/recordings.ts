import * as Sentry from "@sentry/node";
import { Router, type Request } from "express";
import { eq, ne, desc, and, sql, count } from "drizzle-orm";
import { recordings, recordingViews } from "../db/schema.js";
import { db } from "../config/db.js";
import { deleteObject, getObject, getPublicUrl, putObject } from "../services/r2.js";
import { validateBody } from "../middleware/validate.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { updateTitleSchema, SLUG_RE } from "../schemas/upload.js";
import { env } from "../config/env.js";
import { transcribeUrl } from "../services/deepgram.js";
import { wordsToVtt } from "../services/vtt.js";
import { generateSummaryAndTitle } from "../services/summary.js";
import { condenseContext } from "../services/contextCondenser.js";
import * as keys from "../services/storageKeys.js";
import { verifySession, SESSION_COOKIE_NAME } from "../services/auth.js";

export const recordingsRouter = Router();

// "uploading" rows are slugs reserved by /api/upload/presigned whose upload has
// not been completed. They are not recordings yet, so every route here skips them.
const notPendingUpload = ne(recordings.status, "uploading");

function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

// The signed-in user's id on a public route, or null for anonymous callers.
function optionalUserId(req: Request): string | null {
  const token = req.cookies?.[SESSION_COOKIE_NAME] || req.headers.authorization?.replace("Bearer ", "");
  if (!token) return null;
  try {
    return verifySession(token).sub;
  } catch {
    return null;
  }
}

// Get recording metadata (public — for viewer)
recordingsRouter.get("/r/:slug", async (req, res) => {
  try {
    const slug = req.params.slug as string;
    if (!isValidSlug(slug)) {
      res.status(400).json({ error: "Invalid slug" });
      return;
    }

    const results = await db
      .select()
      .from(recordings)
      .where(and(eq(recordings.slug, slug), notPendingUpload))
      .limit(1);

    if (results.length === 0) {
      res.status(404).json({ error: "Recording not found" });
      return;
    }

    const recording = results[0];

    // Fire-and-forget view tracking. Status polls (?poll=1) and the owner
    // opening their own recording are not views.
    const isPoll = req.query.poll === "1";
    const viewerId = optionalUserId(req);
    const isOwner = viewerId !== null && viewerId === recording.userId;
    if (!isPoll && !isOwner) {
      db.insert(recordingViews)
        .values({
          recordingId: recording.id,
          viewerIp: req.ip || null,
          userAgent: req.headers["user-agent"] || null,
          referrer: req.headers["referer"] || null,
        })
        .catch((err) => console.warn("View insert failed:", err));
    }

    res.json({
      slug: recording.slug,
      title: recording.title,
      duration: recording.duration,
      videoUrl: getPublicUrl(recording.storageKey),
      thumbnailUrl: recording.thumbnailKey ? getPublicUrl(recording.thumbnailKey) : null,
      contextUrl: recording.contextKey ? getPublicUrl(recording.contextKey) : null,
      status: recording.status,
      transcriptionStatus: recording.transcriptionStatus,
      summary: recording.summary,
      vttUrl: recording.transcriptionStatus === "completed" ? getPublicUrl(`${recording.slug}.vtt`) : null,
      createdAt: recording.createdAt.toISOString(),
    });
  } catch (err) {
    console.error("Get recording error:", err);
    res.status(500).json({ error: "Failed to get recording" });
  }
});

// Report watch duration
recordingsRouter.post("/r/:slug/watch", async (req, res) => {
  try {
    const slug = req.params.slug as string;
    if (!isValidSlug(slug)) {
      res.status(400).json({ error: "Invalid slug" });
      return;
    }

    const { watchDurationMs } = req.body;
    if (typeof watchDurationMs !== "number" || watchDurationMs < 0) {
      res.status(400).json({ error: "Invalid watchDurationMs" });
      return;
    }

    const results = await db
      .select({ id: recordings.id })
      .from(recordings)
      .where(and(eq(recordings.slug, slug), notPendingUpload))
      .limit(1);

    if (results.length === 0) {
      res.status(404).json({ error: "Recording not found" });
      return;
    }

    const viewerIp = req.ip || null;

    // Update the most recent view for this IP/recording, or insert a new one
    const existing = await db
      .select({ id: recordingViews.id })
      .from(recordingViews)
      .where(
        and(
          eq(recordingViews.recordingId, results[0].id),
          viewerIp ? eq(recordingViews.viewerIp, viewerIp) : sql`${recordingViews.viewerIp} IS NULL`
        )
      )
      .orderBy(desc(recordingViews.createdAt))
      .limit(1);

    if (existing.length > 0) {
      await db
        .update(recordingViews)
        .set({ watchDurationMs })
        .where(eq(recordingViews.id, existing[0].id));
    } else {
      await db.insert(recordingViews).values({
        recordingId: results[0].id,
        viewerIp,
        userAgent: req.headers["user-agent"] || null,
        referrer: req.headers["referer"] || null,
        watchDurationMs,
      });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error("Watch duration error:", err);
    res.status(500).json({ error: "Failed to record watch duration" });
  }
});

// List recordings with pagination (own only)
recordingsRouter.get("/", requireAuth, async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit as string) || 50, 1), 100);
    const offset = Math.max(parseInt(req.query.offset as string) || 0, 0);

    const results = await db
      .select({
        id: recordings.id,
        slug: recordings.slug,
        title: recordings.title,
        duration: recordings.duration,
        fileSize: recordings.fileSize,
        status: recordings.status,
        transcriptionStatus: recordings.transcriptionStatus,
        summary: recordings.summary,
        storageKey: recordings.storageKey,
        thumbnailKey: recordings.thumbnailKey,
        createdAt: recordings.createdAt,
        viewCount: count(recordingViews.id),
      })
      .from(recordings)
      .leftJoin(recordingViews, eq(recordings.id, recordingViews.recordingId))
      .where(and(eq(recordings.userId, req.user!.id), notPendingUpload))
      .groupBy(recordings.id)
      .orderBy(desc(recordings.createdAt))
      .limit(limit)
      .offset(offset);

    const mapped = results.map((r) => ({
      id: r.id,
      slug: r.slug,
      title: r.title,
      duration: r.duration,
      fileSize: r.fileSize,
      status: r.status,
      transcriptionStatus: r.transcriptionStatus,
      summary: r.summary,
      videoUrl: getPublicUrl(r.storageKey),
      thumbnailUrl: r.thumbnailKey ? getPublicUrl(r.thumbnailKey) : null,
      createdAt: r.createdAt.toISOString(),
      viewCount: r.viewCount,
    }));

    res.json({ recordings: mapped, pagination: { limit, offset } });
  } catch (err) {
    console.error("List recordings error:", err);
    res.status(500).json({ error: "Failed to list recordings" });
  }
});

// Delete recording (owner only)
recordingsRouter.delete("/:slug", requireAuth, async (req, res) => {
  try {
    const slug = req.params.slug as string;
    if (!isValidSlug(slug)) {
      res.status(400).json({ error: "Invalid slug" });
      return;
    }

    const results = await db
      .select()
      .from(recordings)
      .where(and(eq(recordings.slug, slug), eq(recordings.userId, req.user!.id), notPendingUpload))
      .limit(1);

    if (results.length === 0) {
      res.status(404).json({ error: "Recording not found" });
      return;
    }

    const recording = results[0];

    // Delete from DB first, then R2 (DB is source of truth)
    await db.delete(recordings).where(eq(recordings.id, recording.id));

    try {
      await deleteObject(recording.storageKey);
    } catch (r2Err) {
      console.warn("R2 delete failed (orphaned file):", recording.storageKey, r2Err);
    }

    // Delete context JSON if exists. The key is derived from the slug, not read
    // from the row: rows completed before keys were derived server-side may
    // hold a client-chosen value.
    if (recording.contextKey) {
      const contextKey = keys.contextKey(recording.slug);
      try {
        await deleteObject(contextKey);
      } catch (ctxErr) {
        console.warn("R2 context delete failed (orphaned file):", contextKey, ctxErr);
      }
    }

    // Also delete VTT file if transcription was completed
    if (recording.transcriptionStatus === "completed") {
      try {
        await deleteObject(`${recording.slug}.vtt`);
      } catch (vttErr) {
        console.warn("R2 VTT delete failed (orphaned file):", `${recording.slug}.vtt`, vttErr);
      }
    }

    res.json({ message: "Recording deleted" });
  } catch (err) {
    console.error("Delete recording error:", err);
    res.status(500).json({ error: "Failed to delete recording" });
  }
});

// Transcribe recording (owner only) — synchronous
recordingsRouter.post("/:slug/transcribe", requireAuth, async (req, res) => {
  try {
    const slug = req.params.slug as string;
    if (!isValidSlug(slug)) {
      res.status(400).json({ error: "Invalid slug" });
      return;
    }

    if (!env.deepgramApiKey || !env.anthropicApiKey) {
      res.status(503).json({ error: "Transcription service not configured" });
      return;
    }

    const results = await db
      .select()
      .from(recordings)
      .where(and(eq(recordings.slug, slug), eq(recordings.userId, req.user!.id), notPendingUpload))
      .limit(1);

    if (results.length === 0) {
      res.status(404).json({ error: "Recording not found" });
      return;
    }

    const recording = results[0];

    if (recording.status !== "ready") {
      res.status(400).json({ error: "Recording is not ready" });
      return;
    }

    if (recording.transcriptionStatus === "processing" || recording.transcriptionStatus === "completed") {
      res.status(400).json({ error: `Transcription already ${recording.transcriptionStatus}` });
      return;
    }

    // Set processing status
    await db.update(recordings).set({ transcriptionStatus: "processing" }).where(eq(recordings.id, recording.id));

    // Return 202 immediately — frontend polls for completion
    res.status(202).json({ transcriptionStatus: "processing" });

    // Fire-and-forget async transcription
    const recordingId = recording.id;
    const recordingTitle = recording.title;
    const storageKey = recording.storageKey;
    const contextKey = recording.contextKey;

    (async () => {
      try {
        const videoUrl = getPublicUrl(storageKey);
        const { words, text } = await transcribeUrl(videoUrl);
        const vtt = wordsToVtt(words);
        await putObject(`${slug}.vtt`, vtt, "text/vtt");

        // Fetch context.json if available
        let condensedContext: string | undefined;
        if (contextKey) {
          try {
            const raw = await getObject(contextKey);
            condensedContext = condenseContext(raw) || undefined;
          } catch (ctxErr) {
            console.warn("Context fetch failed (non-fatal):", ctxErr);
          }
        }

        // Generate summary + title from transcript and/or context
        let summary: string | null = null;
        let generatedTitle: string | undefined;
        const hasTranscript = text.trim().length > 0;
        if (hasTranscript || condensedContext) {
          const result = await generateSummaryAndTitle({
            transcript: hasTranscript ? text : undefined,
            context: condensedContext,
          });
          summary = result.summary;
          generatedTitle = result.title;
        }

        // Only overwrite title if it matches the default date pattern
        const DEFAULT_TITLE_RE = /^Recording \d{1,2}\/\d{1,2}\/\d{4}$/;
        const updateFields: Record<string, unknown> = { transcriptionStatus: "completed", summary };
        if (generatedTitle && (!recordingTitle || DEFAULT_TITLE_RE.test(recordingTitle))) {
          updateFields.title = generatedTitle;
        }

        await db
          .update(recordings)
          .set(updateFields)
          .where(eq(recordings.id, recordingId));
      } catch (err) {
        console.error("Transcribe error:", err);
        Sentry.captureException(err, { tags: { job: "transcribe", slug } });

        try {
          await db
            .update(recordings)
            .set({ transcriptionStatus: "failed" })
            .where(eq(recordings.id, recordingId));
        } catch (dbErr) {
          console.error("Failed to update transcription status:", dbErr);
        }
      }
    })();
  } catch (err) {
    console.error("Transcribe setup error:", err);
    res.status(500).json({ error: "Transcription failed" });
  }
});

// Summarize recording from context only (owner only) — for mic-off recordings
recordingsRouter.post("/:slug/summarize", requireAuth, async (req, res) => {
  try {
    const slug = req.params.slug as string;
    if (!isValidSlug(slug)) {
      res.status(400).json({ error: "Invalid slug" });
      return;
    }

    if (!env.anthropicApiKey) {
      res.status(503).json({ error: "Summary service not configured" });
      return;
    }

    const results = await db
      .select()
      .from(recordings)
      .where(and(eq(recordings.slug, slug), eq(recordings.userId, req.user!.id), notPendingUpload))
      .limit(1);

    if (results.length === 0) {
      res.status(404).json({ error: "Recording not found" });
      return;
    }

    const recording = results[0];

    if (recording.status !== "ready") {
      res.status(400).json({ error: "Recording is not ready" });
      return;
    }

    if (!recording.contextKey) {
      res.status(400).json({ error: "Recording has no context data" });
      return;
    }

    // Idempotency: skip if summary already exists
    if (recording.summary) {
      res.json({ transcriptionStatus: recording.transcriptionStatus, summary: recording.summary, title: recording.title });
      return;
    }

    // Set processing status
    await db.update(recordings).set({ transcriptionStatus: "processing" }).where(eq(recordings.id, recording.id));

    // Return 202 immediately — frontend polls for completion
    res.status(202).json({ transcriptionStatus: "processing" });

    // Fire-and-forget async summarization
    const recordingId = recording.id;
    const recordingTitle = recording.title;
    const contextKey = recording.contextKey;

    (async () => {
      try {
        const raw = await getObject(contextKey!);
        const condensedContext = condenseContext(raw);

        if (!condensedContext) {
          await db.update(recordings).set({ transcriptionStatus: "completed" }).where(eq(recordings.id, recordingId));
          return;
        }

        const result = await generateSummaryAndTitle({ context: condensedContext });

        // Only overwrite title if it matches the default date pattern
        const DEFAULT_TITLE_RE = /^Recording \d{1,2}\/\d{1,2}\/\d{4}$/;
        const updateFields: Record<string, unknown> = {
          transcriptionStatus: "completed",
          summary: result.summary,
        };
        if (!recordingTitle || DEFAULT_TITLE_RE.test(recordingTitle)) {
          updateFields.title = result.title;
        }

        await db
          .update(recordings)
          .set(updateFields)
          .where(eq(recordings.id, recordingId));
      } catch (err) {
        console.error("Summarize error:", err);
        Sentry.captureException(err, { tags: { job: "summarize", slug } });

        try {
          await db
            .update(recordings)
            .set({ transcriptionStatus: "failed" })
            .where(eq(recordings.id, recordingId));
        } catch (dbErr) {
          console.error("Failed to update transcription status:", dbErr);
        }
      }
    })();
  } catch (err) {
    console.error("Summarize setup error:", err);
    res.status(500).json({ error: "Summarization failed" });
  }
});

// Update recording title (owner only)
recordingsRouter.patch("/:slug", requireAuth, validateBody(updateTitleSchema), async (req, res) => {
  try {
    const slug = req.params.slug as string;
    if (!isValidSlug(slug)) {
      res.status(400).json({ error: "Invalid slug" });
      return;
    }

    const { title } = req.body;

    const results = await db
      .select()
      .from(recordings)
      .where(and(eq(recordings.slug, slug), eq(recordings.userId, req.user!.id), notPendingUpload))
      .limit(1);

    if (results.length === 0) {
      res.status(404).json({ error: "Recording not found" });
      return;
    }

    await db.update(recordings).set({ title: title.trim() }).where(eq(recordings.id, results[0].id));

    res.json({ ...results[0], title: title.trim() });
  } catch (err) {
    console.error("Update recording error:", err);
    res.status(500).json({ error: "Failed to update recording" });
  }
});
