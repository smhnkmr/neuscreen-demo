import type { Word } from "./deepgram.js";

function formatTimestamp(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
}

export function wordsToVtt(words: Word[]): string {
  if (words.length === 0) return "WEBVTT\n";

  const cues: { start: number; end: number; text: string }[] = [];
  let cueStart = words[0].start;
  let cueWords: string[] = [];

  for (const w of words) {
    if (w.start - cueStart >= 7 && cueWords.length > 0) {
      cues.push({ start: cueStart, end: words[words.indexOf(w) - 1].end, text: cueWords.join(" ") });
      cueStart = w.start;
      cueWords = [];
    }
    cueWords.push(w.word);
  }

  if (cueWords.length > 0) {
    cues.push({ start: cueStart, end: words[words.length - 1].end, text: cueWords.join(" ") });
  }

  const lines = ["WEBVTT", ""];
  for (const cue of cues) {
    lines.push(`${formatTimestamp(cue.start)} --> ${formatTimestamp(cue.end)}`);
    lines.push(cue.text);
    lines.push("");
  }

  return lines.join("\n");
}
