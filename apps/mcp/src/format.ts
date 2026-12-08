import type { RecordingData, ContextEvent } from './api.js';
import { vttToTimestamped } from './vtt.js';

/**
 * Format a full recording context into a readable text block for LLM consumption.
 */
export function formatFullContext(data: RecordingData): string {
  const { meta, context, vtt } = data;
  const lines: string[] = [];

  // Header
  lines.push(`# Recording: ${meta.title || meta.slug}`);
  lines.push(`- Slug: ${meta.slug}`);
  if (meta.duration) lines.push(`- Duration: ${meta.duration} seconds`);
  lines.push(`- Status: ${meta.status}`);
  lines.push(`- Created: ${meta.createdAt}`);
  if (meta.summary) lines.push(`- Summary: ${meta.summary}`);

  // Page metadata from page-start event
  if (context) {
    const pageStart = context.events.find(e => e.type === 'page-start');
    if (pageStart) {
      lines.push('');
      lines.push('## Page Info');
      if (pageStart.url) lines.push(`- URL: ${pageStart.url}`);
      if (pageStart.text) lines.push(`- Title: ${pageStart.text}`);
      if (pageStart.viewport) lines.push(`- Viewport: ${pageStart.viewport.width}x${pageStart.viewport.height}`);
      if (pageStart.meta?.userAgent) lines.push(`- User Agent: ${pageStart.meta.userAgent}`);
    }

    lines.push('');
    lines.push(`- Capture Mode: ${context.captureMode}`);
    lines.push(`- Event Count: ${context.eventCount}`);
  }

  // Transcript
  if (vtt) {
    lines.push('');
    lines.push('## Transcript');
    lines.push(vttToTimestamped(vtt));
  }

  // Event timeline
  if (context) {
    lines.push('');
    lines.push('## Event Timeline');
    lines.push(formatEventTimeline(context.events));

    // Network calls (aggregated)
    const networkEvents = extractNetworkCalls(context.events);
    if (networkEvents.length > 0) {
      lines.push('');
      lines.push('## Network Calls');
      lines.push(formatNetworkCalls(networkEvents));
    }
  }

  return lines.join('\n');
}

/**
 * Format events into a numbered timeline.
 */
export function formatEventTimeline(events: ContextEvent[], typeFilter?: string): string {
  const filtered = typeFilter
    ? events.filter(e => e.type === typeFilter)
    : events;

  return filtered.map((e, i) => {
    const t = (e.t / 1000).toFixed(1);
    let line = `${i + 1}. [${t}s] ${e.type.toUpperCase()}`;

    if (e.type === 'page-start') {
      if (e.url) line += ` url=${e.url}`;
      if (e.text) line += ` title="${e.text}"`;
    } else if (e.type === 'click') {
      if (e.text) line += ` "${e.text}"`;
      if (e.selector) line += ` selector=${e.selector}`;
      if (e.position) line += ` position=(${e.position.x},${e.position.y})`;
    } else if (e.type === 'input') {
      if (e.label) line += ` label="${e.label}"`;
      if (e.value) line += ` value="${e.value}"`;
      if (e.selector) line += ` selector=${e.selector}`;
    } else if (e.type === 'scroll') {
      if (e.selector) line += ` target=${e.selector}`;
    } else if (e.type === 'navigate') {
      if (e.url) line += ` url=${e.url}`;
    } else if (e.type === 'console') {
      if (e.text) line += ` ${e.text}`;
    }

    // DOM mutations
    if (e.response?.domChanged) {
      const added = e.response.newElements?.length || 0;
      const removed = e.response.removedElements?.length || 0;
      line += ` → DOM +${added}/-${removed}`;
    }

    // Inline network calls count
    if (e.response?.networkCalls?.length) {
      line += ` (${e.response.networkCalls.length} network call${e.response.networkCalls.length > 1 ? 's' : ''})`;
    }

    return line;
  }).join('\n');
}

interface NetworkCall {
  t: number;
  url: string;
  method: string;
  status: number;
  durationMs: number;
  contentType?: string;
  contentLength?: number;
  preview?: string;
}

function extractNetworkCalls(events: ContextEvent[]): NetworkCall[] {
  const calls: NetworkCall[] = [];
  for (const e of events) {
    if (e.response?.networkCalls) {
      for (const nc of e.response.networkCalls) {
        calls.push({ t: e.t, ...nc });
      }
    }
  }
  return calls;
}

function formatNetworkCalls(calls: NetworkCall[]): string {
  return calls.map((nc, i) => {
    const t = (nc.t / 1000).toFixed(1);
    let line = `${i + 1}. [${t}s] ${nc.method} ${nc.url} → ${nc.status} (${nc.durationMs}ms)`;
    if (nc.contentType) line += `\n   Content-Type: ${nc.contentType}`;
    if (nc.contentLength) line += `, ${nc.contentLength} bytes`;
    if (nc.preview) line += `\n   Preview: ${nc.preview.slice(0, 200)}`;
    return line;
  }).join('\n');
}
