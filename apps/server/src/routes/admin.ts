import { Router } from "express";
import { sql, eq, ne, and, count, desc } from "drizzle-orm";
import { db } from "../config/db.js";
import { users, recordings, recordingViews } from "../db/schema.js";
import { env } from "../config/env.js";

export const adminRouter = Router();

adminRouter.get("/stats", async (req, res) => {
  const key = req.headers["x-admin-key"];
  if (!env.adminApiKey || key !== env.adminApiKey) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  try {
    const oneWeekAgo = sql`NOW() - INTERVAL '7 days'`;

    const [userStats] = await db
      .select({
        total: count(),
        thisWeek: count(sql`CASE WHEN ${users.createdAt} > ${oneWeekAgo} THEN 1 END`),
      })
      .from(users);

    const [recordingStats] = await db
      .select({
        total: count(),
        thisWeek: count(sql`CASE WHEN ${recordings.createdAt} > ${oneWeekAgo} THEN 1 END`),
      })
      .from(recordings)
      .where(eq(recordings.status, "ready"));

    const [viewStats] = await db
      .select({
        total: count(),
        thisWeek: count(sql`CASE WHEN ${recordingViews.createdAt} > ${oneWeekAgo} THEN 1 END`),
      })
      .from(recordingViews);

    const topUsers = await db
      .select({
        email: users.email,
        recordingCount: count(recordings.id),
        totalViews: sql<number>`COALESCE(SUM(view_counts.vc), 0)::int`.as("totalViews"),
      })
      .from(users)
      // Skip slugs reserved by /api/upload/presigned that were never completed
      .innerJoin(recordings, and(eq(users.id, recordings.userId), ne(recordings.status, "uploading")))
      .leftJoin(
        sql`(SELECT recording_id, COUNT(*)::int AS vc FROM recording_views GROUP BY recording_id) AS view_counts`,
        sql`view_counts.recording_id = ${recordings.id}`
      )
      .groupBy(users.id, users.email)
      .orderBy(desc(sql`count(${recordings.id})`))
      .limit(10);

    res.json({
      users: { total: userStats.total, thisWeek: userStats.thisWeek },
      recordings: { total: recordingStats.total, thisWeek: recordingStats.thisWeek },
      views: { total: viewStats.total, thisWeek: viewStats.thisWeek },
      topUsers,
    });
  } catch (err) {
    console.error("Admin stats error:", err);
    res.status(500).json({ error: "Failed to fetch stats" });
  }
});
