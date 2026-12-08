// In-memory stand-ins for the external services. Registered with vi.mock in
// test/setup.ts; tests import the state objects below to seed and inspect them.
// This module must not import anything from src/ at runtime: setup.ts loads it
// before the test environment variables are in place.
import type { Word } from "../../src/services/deepgram.js";

// --- R2 (services/r2.ts) ---------------------------------------------------

const FAKE_R2_ORIGIN = "https://r2.fake.test";

interface StoredObject {
  body: string;
  size: number;
  contentType?: string;
}

export const r2 = {
  objects: new Map<string, StoredObject>(),
  presigned: [] as { key: string; contentType: string; maxSize?: number }[],
  deleted: [] as string[],
  /** Keys whose deleteObject call should throw, as a storage outage would. */
  failDeletes: new Set<string>(),

  /** Does what a browser does with a presigned URL: PUT bytes to its key. */
  putViaPresignedUrl(presignedUrl: string, size: number, body = ""): string {
    const url = new URL(presignedUrl);
    if (url.origin !== FAKE_R2_ORIGIN) throw new Error(`Not a fake presigned URL: ${presignedUrl}`);
    const key = decodeURIComponent(url.pathname.slice(1));
    r2.objects.set(key, { body, size });
    return key;
  },
};

function notFound(): Error {
  return Object.assign(new Error("NotFound"), { name: "NotFound", $metadata: { httpStatusCode: 404 } });
}

export const fakeR2 = {
  async getPresignedPutUrl(key: string, contentType: string, maxSize?: number): Promise<string> {
    r2.presigned.push({ key, contentType, maxSize });
    return `${FAKE_R2_ORIGIN}/${encodeURIComponent(key)}?X-Amz-Signature=fake`;
  },
  async headObject(key: string) {
    const obj = r2.objects.get(key);
    if (!obj) throw notFound();
    return { ContentLength: obj.size, ContentType: obj.contentType };
  },
  async deleteObject(key: string): Promise<void> {
    r2.deleted.push(key);
    if (r2.failDeletes.has(key)) throw new Error(`Fake R2 delete failure: ${key}`);
    r2.objects.delete(key);
  },
  async putObject(key: string, body: string, contentType: string): Promise<void> {
    r2.objects.set(key, { body, size: Buffer.byteLength(body), contentType });
  },
  async getObject(key: string): Promise<string> {
    const obj = r2.objects.get(key);
    if (!obj) throw notFound();
    return obj.body;
  },
};

// --- Resend (services/email.ts) --------------------------------------------

export const email = {
  outbox: [] as { to: string; code: string }[],
};

export async function sendOtpEmail(to: string, code: string): Promise<void> {
  email.outbox.push({ to, code });
}

// --- Deepgram (services/deepgram.ts) ---------------------------------------

export const deepgram = {
  calls: [] as string[],
  result: { words: [] as Word[], text: "" },
  error: null as Error | null,
};

export async function transcribeUrl(audioUrl: string): Promise<{ words: Word[]; text: string }> {
  deepgram.calls.push(audioUrl);
  if (deepgram.error) throw deepgram.error;
  return deepgram.result;
}

// --- Anthropic summary (services/summary.ts) -------------------------------

export const summarizer = {
  calls: [] as { transcript?: string; context?: string }[],
  result: { title: "Generated title", summary: "Generated summary." },
};

export async function generateSummaryAndTitle(input: { transcript?: string; context?: string }) {
  summarizer.calls.push(input);
  return summarizer.result;
}

export function resetFakes(): void {
  r2.objects.clear();
  r2.presigned.length = 0;
  r2.deleted.length = 0;
  r2.failDeletes.clear();
  email.outbox.length = 0;
  deepgram.calls.length = 0;
  deepgram.result = { words: [], text: "" };
  deepgram.error = null;
  summarizer.calls.length = 0;
  summarizer.result = { title: "Generated title", summary: "Generated summary." };
}
