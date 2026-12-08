import {
  pgTable,
  uuid,
  text,
  bigint,
  integer,
  timestamp,
  boolean,
  index,
  inet,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").unique().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const otpCodes = pgTable(
  "otp_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    code: text("code").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    used: boolean("used").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_otp_codes_email").on(table.email)]
);

export const recordings = pgTable(
  "recordings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").unique().notNull(),
    title: text("title"),
    storageKey: text("storage_key").notNull(),
    fileSize: bigint("file_size", { mode: "number" }).notNull(),
    duration: integer("duration"),
    mimeType: text("mime_type").default("video/webm").notNull(),
    status: text("status", { enum: ["uploading", "processing", "ready", "failed"] })
      .default("uploading")
      .notNull(),
    userId: uuid("user_id").references(() => users.id),
    transcriptionStatus: text("transcription_status"),
    summary: text("summary"),
    thumbnailKey: text("thumbnail_key"),
    contextKey: text("context_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("idx_recordings_slug").on(table.slug),
    index("idx_recordings_created").on(table.createdAt),
    index("idx_recordings_user_id").on(table.userId),
  ]
);

export const feedback = pgTable("feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .references(() => users.id)
    .notNull(),
  message: text("message").notNull(),
  page: text("page"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const recordingViews = pgTable(
  "recording_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recordingId: uuid("recording_id")
      .references(() => recordings.id, { onDelete: "cascade" })
      .notNull(),
    viewerIp: inet("viewer_ip"),
    userAgent: text("user_agent"),
    referrer: text("referrer"),
    watchDurationMs: integer("watch_duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("idx_views_recording").on(table.recordingId)]
);
