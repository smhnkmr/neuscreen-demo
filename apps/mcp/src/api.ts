export interface RecordingMeta {
  slug: string;
  title: string;
  duration: number;
  videoUrl: string;
  thumbnailUrl: string | null;
  contextUrl: string | null;
  status: string;
  transcriptionStatus: string;
  summary: string | null;
  vttUrl: string | null;
  createdAt: string;
}

export interface ContextEvent {
  t: number;
  type: 'click' | 'input' | 'scroll' | 'navigate' | 'console' | 'network' | 'page-start' | 'screenshot';
  selector?: string;
  aria?: string;
  text?: string;
  position?: { x: number; y: number };
  url?: string;
  value?: string;
  label?: string;
  screenshot?: string;
  viewport?: { width: number; height: number };
  meta?: {
    userAgent?: string;
    language?: string;
    devicePixelRatio?: number;
  };
  response?: {
    domChanged?: boolean;
    newElements?: string[];
    removedElements?: string[];
    consoleErrors?: string[];
    networkCalls?: {
      url: string;
      method: string;
      status: number;
      durationMs: number;
      contentType?: string;
      contentLength?: number;
      preview?: string;
      requestContentType?: string;
    }[];
  };
}

export interface ContextManifest {
  version: number;
  captureMode: string;
  startedAt: string;
  duration: number;
  eventCount: number;
  events: ContextEvent[];
}

export interface RecordingData {
  meta: RecordingMeta;
  context: ContextManifest | null;
  vtt: string | null;
}

/**
 * Extract slug from a neuscreen URL or raw slug string.
 */
export function extractSlug(input: string): string {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(/\/v\/([A-Za-z0-9_-]{4,20})/);
  if (urlMatch) return urlMatch[1];
  const slugMatch = trimmed.match(/^([A-Za-z0-9_-]{4,20})$/);
  if (slugMatch) return slugMatch[1];
  throw new Error(`Invalid recording URL or slug: "${input}"`);
}

/**
 * Fetch recording metadata, context manifest, and VTT transcript.
 */
export async function fetchRecording(slug: string, apiBase: string): Promise<RecordingData> {
  const res = await fetch(`${apiBase}/api/recordings/r/${slug}`);
  if (!res.ok) {
    if (res.status === 404) throw new Error(`Recording not found: ${slug}`);
    throw new Error(`API error ${res.status}: ${await res.text()}`);
  }
  const meta: RecordingMeta = await res.json();

  const context: ContextManifest | null = meta.contextUrl
    ? await fetch(meta.contextUrl).then(r => r.ok ? r.json() : null).catch(() => null)
    : null;

  const vtt: string | null = meta.vttUrl
    ? await fetch(meta.vttUrl).then(r => r.ok ? r.text() : null).catch(() => null)
    : null;

  return { meta, context, vtt };
}
