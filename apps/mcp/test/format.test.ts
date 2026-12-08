import { describe, expect, it } from "vitest";
import type { ContextEvent, ContextManifest, RecordingData, RecordingMeta } from "../src/api.js";
import { formatEventTimeline, formatFullContext } from "../src/format.js";

const events: ContextEvent[] = [
  {
    t: 0,
    type: "page-start",
    url: "https://shop.example.com/cart",
    text: "Cart",
    viewport: { width: 1280, height: 720 },
    meta: { userAgent: "TestBrowser/1.0" },
  },
  {
    t: 1500,
    type: "click",
    text: "Checkout",
    selector: "#checkout",
    position: { x: 640, y: 400 },
    response: {
      domChanged: true,
      newElements: ["div.modal", "button.close"],
      removedElements: ["div.spinner"],
      networkCalls: [
        {
          url: "https://api.example.com/orders",
          method: "POST",
          status: 500,
          durationMs: 120,
          contentType: "application/json",
          contentLength: 42,
          preview: '{"error":"boom"}',
        },
      ],
    },
  },
  { t: 2200, type: "input", label: "Coupon", value: "SAVE10", selector: "#coupon" },
  { t: 3000, type: "scroll", selector: "main" },
  { t: 4000, type: "navigate", url: "https://shop.example.com/help" },
  {
    t: 4600,
    type: "network",
    response: {
      networkCalls: [
        { url: "https://api.example.com/a", method: "GET", status: 200, durationMs: 5 },
        { url: "https://api.example.com/b", method: "GET", status: 404, durationMs: 7 },
      ],
    },
  },
];

const meta: RecordingMeta = {
  slug: "abcd1234",
  title: "Checkout fails",
  duration: 42,
  videoUrl: "https://media.example.test/abcd1234.webm",
  thumbnailUrl: null,
  contextUrl: "https://media.example.test/abcd1234-context.json",
  status: "ready",
  transcriptionStatus: "completed",
  summary: "Checkout returns a 500.",
  vttUrl: "https://media.example.test/abcd1234.vtt",
  createdAt: "2026-03-14T10:00:00.000Z",
};

const context: ContextManifest = {
  version: 1,
  captureMode: "tab",
  startedAt: "2026-03-14T09:59:00.000Z",
  duration: 42,
  eventCount: events.length,
  events,
};

const vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\nI click checkout\n";

describe("formatEventTimeline", () => {
  it("numbers events, converts ms to seconds and summarises DOM and network effects", () => {
    expect(formatEventTimeline(events).split("\n")).toEqual([
      '1. [0.0s] PAGE-START url=https://shop.example.com/cart title="Cart"',
      '2. [1.5s] CLICK "Checkout" selector=#checkout position=(640,400) → DOM +2/-1 (1 network call)',
      '3. [2.2s] INPUT label="Coupon" value="SAVE10" selector=#coupon',
      "4. [3.0s] SCROLL target=main",
      "5. [4.0s] NAVIGATE url=https://shop.example.com/help",
      "6. [4.6s] NETWORK (2 network calls)",
    ]);
  });

  it("filters by event type and renumbers", () => {
    expect(formatEventTimeline(events, "navigate")).toBe("1. [4.0s] NAVIGATE url=https://shop.example.com/help");
  });
});

describe("formatFullContext", () => {
  it("renders header, page info, transcript, timeline and aggregated network calls", () => {
    const text = formatFullContext({ meta, context, vtt });

    expect(text).toContain(
      [
        "# Recording: Checkout fails",
        "- Slug: abcd1234",
        "- Duration: 42 seconds",
        "- Status: ready",
        "- Created: 2026-03-14T10:00:00.000Z",
        "- Summary: Checkout returns a 500.",
        "",
        "## Page Info",
        "- URL: https://shop.example.com/cart",
        "- Title: Cart",
        "- Viewport: 1280x720",
        "- User Agent: TestBrowser/1.0",
        "",
        "- Capture Mode: tab",
        "- Event Count: 6",
        "",
        "## Transcript",
        "[00:00:01] I click checkout",
        "",
        "## Event Timeline",
        '1. [0.0s] PAGE-START url=https://shop.example.com/cart title="Cart"',
      ].join("\n")
    );
    expect(text.slice(text.indexOf("## Network Calls"))).toBe(
      [
        "## Network Calls",
        "1. [1.5s] POST https://api.example.com/orders → 500 (120ms)",
        "   Content-Type: application/json, 42 bytes",
        '   Preview: {"error":"boom"}',
        "2. [4.6s] GET https://api.example.com/a → 200 (5ms)",
        "3. [4.6s] GET https://api.example.com/b → 404 (7ms)",
      ].join("\n")
    );
  });

  it("renders only the header when there is no context or transcript", () => {
    const data: RecordingData = {
      meta: { ...meta, title: "", duration: 0, summary: null },
      context: null,
      vtt: null,
    };

    expect(formatFullContext(data)).toBe(
      ["# Recording: abcd1234", "- Slug: abcd1234", "- Status: ready", "- Created: 2026-03-14T10:00:00.000Z"].join("\n")
    );
  });
});
