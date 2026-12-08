import Anthropic from "@anthropic-ai/sdk";
import { env } from "../config/env.js";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!client) {
    if (!env.anthropicApiKey) throw new Error("ANTHROPIC_API_KEY not configured");
    client = new Anthropic({ apiKey: env.anthropicApiKey });
  }
  return client;
}

interface SummaryInput {
  transcript?: string;
  context?: string;
}

interface SummaryResult {
  title: string;
  summary: string;
}

const SYSTEM_PROMPT = `You summarize screen recordings. You will receive a transcript and/or a timeline of user interactions.

Respond with JSON only: {"title": "...", "summary": "..."}
- title: 3-7 word descriptive title for the recording (no quotes around the title text)
- summary: 2-3 concise sentences describing what was shown/discussed/done`;

export async function generateSummaryAndTitle(input: SummaryInput): Promise<SummaryResult> {
  const { transcript, context } = input;
  if (!transcript && !context) {
    throw new Error("At least one of transcript or context is required");
  }

  const parts: string[] = [];
  if (transcript) {
    parts.push(`## Transcript\n${transcript}`);
  }
  if (context) {
    parts.push(`## User Interaction Timeline\n${context}`);
  }
  const userContent = parts.join("\n\n");

  const anthropic = getClient();
  const message = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 400,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userContent }],
  });

  const block = message.content[0];
  if (block.type !== "text") throw new Error("Unexpected response format from Claude");

  const raw = block.text.trim();

  try {
    // Try to extract JSON from the response (handle markdown code blocks)
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error("No JSON found");
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      title: String(parsed.title || "Screen Recording").slice(0, 100),
      summary: String(parsed.summary || raw),
    };
  } catch {
    // Fallback: use raw text as summary
    return {
      title: "Screen Recording",
      summary: raw,
    };
  }
}
