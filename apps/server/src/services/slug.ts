import { nanoid } from "nanoid";
import { eq } from "drizzle-orm";
import { recordings } from "../db/schema.js";
import { db } from "../config/db.js";

const SLUG_LENGTH = 8;

export async function generateUniqueSlug(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const slug = nanoid(SLUG_LENGTH);
    const existing = await db
      .select({ id: recordings.id })
      .from(recordings)
      .where(eq(recordings.slug, slug))
      .limit(1);
    if (existing.length === 0) return slug;
  }
  throw new Error("Failed to generate unique slug after 10 attempts");
}
