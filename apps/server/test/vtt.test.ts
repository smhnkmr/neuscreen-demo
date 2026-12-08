import { describe, expect, it } from "vitest";
import { wordsToVtt } from "../src/services/vtt.js";

describe("wordsToVtt", () => {
  it("returns a bare header when there are no words", () => {
    expect(wordsToVtt([])).toBe("WEBVTT\n");
  });

  it("groups words into cues of up to 7 seconds and formats HH:MM:SS.mmm timestamps", () => {
    const vtt = wordsToVtt([
      { word: "Open", start: 0, end: 0.5 },
      { word: "settings", start: 3, end: 3.5 },
      // 7.25 s after the first cue started: begins a new cue
      { word: "then", start: 7.25, end: 7.75 },
      // past the hour mark
      { word: "save", start: 3725.5, end: 3726 },
    ]);

    expect(vtt).toBe(
      [
        "WEBVTT",
        "",
        "00:00:00.000 --> 00:00:03.500",
        "Open settings",
        "",
        "00:00:07.250 --> 00:00:07.750",
        "then",
        "",
        "01:02:05.500 --> 01:02:06.000",
        "save",
        "",
      ].join("\n")
    );
  });
});
