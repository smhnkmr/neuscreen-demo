#!/usr/bin/env node

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { extractSlug, fetchRecording } from './api.js';
import { formatFullContext, formatEventTimeline } from './format.js';
import { vttToTimestamped } from './vtt.js';

// Defaults to a local server so an unconfigured install never queries someone
// else's instance. Point this at https://neuscreen-api.onrender.com for the
// hosted product — that is the API host, not the neuscreen.app web app.
const API_BASE = process.env.NEUSCREEN_API_URL || 'http://localhost:3001';

const server = new McpServer({
  name: 'neuscreen',
  version: '1.0.0',
});

// Tool 1: Full recording context
server.tool(
  'get_recording_context',
  'Get the full AI-readable context of a neuscreen recording including page info, events, DOM mutations, network calls, and transcript',
  { url: z.string().describe('Neuscreen recording URL (e.g. https://www.neuscreen.app/v/abc123) or slug (e.g. abc123)') },
  async ({ url }) => {
    const slug = extractSlug(url);
    const data = await fetchRecording(slug, API_BASE);
    const text = formatFullContext(data);
    return { content: [{ type: 'text', text }] };
  }
);

// Tool 2: Screenshots
server.tool(
  'get_recording_screenshots',
  'Get screenshots from a neuscreen recording as images. Returns base64-encoded JPEG screenshots with timestamps.',
  {
    url: z.string().describe('Neuscreen recording URL or slug'),
    max: z.number().optional().default(5).describe('Maximum number of screenshots to return (default 5)'),
  },
  async ({ url, max }) => {
    const slug = extractSlug(url);
    const data = await fetchRecording(slug, API_BASE);

    if (!data.context) {
      return { content: [{ type: 'text', text: 'No context data available for this recording.' }] };
    }

    // Collect events that have screenshots
    const screenshotEvents = data.context.events.filter(e => e.screenshot);
    if (screenshotEvents.length === 0) {
      return { content: [{ type: 'text', text: 'No screenshots found in this recording.' }] };
    }

    // Evenly sample if more than max
    const selected = screenshotEvents.length <= max
      ? screenshotEvents
      : Array.from({ length: max }, (_, i) =>
          screenshotEvents[Math.floor(i * screenshotEvents.length / max)]
        );

    const content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[] = [];
    for (const event of selected) {
      const t = (event.t / 1000).toFixed(1);
      content.push({ type: 'text', text: `Screenshot at ${t}s (${event.type}${event.text ? `: "${event.text}"` : ''})` });

      // screenshot field is a base64 data URL like "data:image/jpeg;base64,..."
      const base64 = event.screenshot!.replace(/^data:image\/\w+;base64,/, '');
      content.push({ type: 'image', data: base64, mimeType: 'image/jpeg' });
    }

    return { content };
  }
);

// Tool 3: Events only
server.tool(
  'get_recording_events',
  'Get the event timeline from a neuscreen recording. Lighter than full context — no transcript or screenshots.',
  {
    url: z.string().describe('Neuscreen recording URL or slug'),
    type: z.string().optional().describe('Filter by event type: click, input, scroll, navigate, console, network, page-start'),
  },
  async ({ url, type }) => {
    const slug = extractSlug(url);
    const data = await fetchRecording(slug, API_BASE);

    if (!data.context) {
      return { content: [{ type: 'text', text: 'No context data available for this recording.' }] };
    }

    const text = formatEventTimeline(data.context.events, type);
    const header = type
      ? `## ${type.toUpperCase()} Events for ${data.meta.title || data.meta.slug}`
      : `## Event Timeline for ${data.meta.title || data.meta.slug}`;

    return { content: [{ type: 'text', text: `${header}\n\n${text}` }] };
  }
);

// Tool 4: Transcript only
server.tool(
  'get_recording_transcript',
  'Get just the transcript of a neuscreen recording with timestamps.',
  { url: z.string().describe('Neuscreen recording URL or slug') },
  async ({ url }) => {
    const slug = extractSlug(url);
    const data = await fetchRecording(slug, API_BASE);

    if (!data.vtt) {
      return { content: [{ type: 'text', text: 'No transcript available for this recording.' }] };
    }

    const transcript = vttToTimestamped(data.vtt);
    const header = `## Transcript: ${data.meta.title || data.meta.slug}`;
    return { content: [{ type: 'text', text: `${header}\n\n${transcript}` }] };
  }
);

// Start server
const transport = new StdioServerTransport();
await server.connect(transport);
