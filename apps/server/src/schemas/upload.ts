import { z } from "zod";

export const MAX_FILE_SIZE = 100 * 1024 * 1024; // 100 MB
const MAX_THUMBNAIL_SIZE = 1 * 1024 * 1024; // 1 MB
const MAX_CONTEXT_SIZE = 5 * 1024 * 1024; // 5 MB
const SUPPORTED_MIME_TYPES = ["video/webm", "video/mp4"] as const;

export const SLUG_RE = /^[A-Za-z0-9_-]{4,20}$/;

export const presignedSchema = z.object({
  filename: z.string().min(1).max(255),
  size: z.number().int().positive().max(MAX_FILE_SIZE),
  mimeType: z.enum(SUPPORTED_MIME_TYPES),
});

export const completeSchema = z.object({
  slug: z.string().regex(SLUG_RE, "Invalid slug format"),
  fileSize: z.number().int().positive().max(MAX_FILE_SIZE),
  duration: z.number().positive().optional(),
  title: z.string().max(200).optional(),
  thumbnailKey: z.string().max(200).optional(),
  contextKey: z.string().max(200).optional(),
});

export const presignedThumbnailSchema = z.object({
  slug: z.string().regex(SLUG_RE, "Invalid slug format"),
  size: z.number().int().positive().max(MAX_THUMBNAIL_SIZE),
});

export const presignedContextSchema = z.object({
  slug: z.string().regex(SLUG_RE, "Invalid slug format"),
  size: z.number().int().positive().max(MAX_CONTEXT_SIZE),
});

export const updateTitleSchema = z.object({
  title: z.string().min(1).max(200),
});
