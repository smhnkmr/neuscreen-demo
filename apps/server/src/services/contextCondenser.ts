const MAX_OUTPUT_CHARS = 12000;

interface ContextEvent {
  type: string;
  ts?: number;
  url?: string;
  tag?: string;
  text?: string;
  aria?: string;
  selector?: string;
  label?: string;
  value?: string;
  level?: string;
  message?: string;
  method?: string;
  status?: number;
  statusText?: string;
  [key: string]: unknown;
}

function formatTimestamp(ts: number): string {
  return `[${ts.toFixed(1)}s]`;
}

function formatEvent(event: ContextEvent): string | null {
  const ts = event.ts ?? 0;
  const prefix = formatTimestamp(ts);

  switch (event.type) {
    case "page-start":
      return `${prefix} Page loaded: ${event.url ?? "unknown"}`;

    case "navigate":
      return `${prefix} Navigated to: ${event.url ?? "unknown"}`;

    case "click": {
      const target = event.aria || event.text || event.selector || "element";
      const tag = event.tag ? ` (${event.tag})` : "";
      return `${prefix} Clicked: "${target}"${tag}`;
    }

    case "input": {
      const label = event.label || event.selector || "field";
      const val = event.value ? ` = "${event.value}"` : "";
      return `${prefix} Input: "${label}"${val}`;
    }

    case "console":
      if (event.level === "error") {
        return `${prefix} Console error: ${event.message ?? ""}`;
      }
      return null;

    case "network":
      if (event.status && event.status >= 400) {
        return `${prefix} Network error: ${event.method ?? "GET"} ${event.url ?? ""} → ${event.status} ${event.statusText ?? ""}`;
      }
      return null;

    default:
      return null;
  }
}

export function condenseContext(raw: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return "";
  }

  // Handle both array format and {events: [...]} format
  let events: ContextEvent[];
  if (Array.isArray(parsed)) {
    events = parsed;
  } else if (parsed && typeof parsed === "object" && "events" in parsed && Array.isArray((parsed as { events: unknown }).events)) {
    events = (parsed as { events: ContextEvent[] }).events;
  } else {
    return "";
  }

  const lines: string[] = [];
  let totalChars = 0;

  for (const event of events) {
    if (!event || typeof event !== "object" || !event.type) continue;

    // Skip scroll events and screenshot data
    if (event.type === "scroll" || event.type === "screenshot") continue;

    const line = formatEvent(event);
    if (!line) continue;

    if (totalChars + line.length > MAX_OUTPUT_CHARS) break;
    lines.push(line);
    totalChars += line.length + 1; // +1 for newline
  }

  return lines.join("\n");
}
