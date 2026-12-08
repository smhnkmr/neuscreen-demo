import { DeepgramClient } from "@deepgram/sdk";
import { env } from "../config/env.js";

export interface Word {
  word: string;
  start: number;
  end: number;
}

let client: DeepgramClient | null = null;

function getClient(): DeepgramClient {
  if (!client) {
    if (!env.deepgramApiKey) throw new Error("DEEPGRAM_API_KEY not configured");
    client = new DeepgramClient({ apiKey: env.deepgramApiKey });
  }
  return client;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export async function transcribeUrl(audioUrl: string): Promise<{ words: Word[]; text: string }> {
  const deepgram = getClient();

  const response = await withTimeout(
    deepgram.listen.v1.media.transcribeUrl({
      url: audioUrl,
      model: "nova-2",
      smart_format: true,
      punctuate: true,
    }),
    3 * 60 * 1000,
    "Deepgram transcription"
  );

  const channel = (response as any).results?.channels?.[0];
  const alternative = channel?.alternatives?.[0];

  if (!alternative) {
    throw new Error("No transcription results returned");
  }

  const words: Word[] = (alternative.words ?? []).map((w: any) => ({
    word: w.word as string,
    start: w.start as number,
    end: w.end as number,
  }));

  return { words, text: alternative.transcript ?? "" };
}
