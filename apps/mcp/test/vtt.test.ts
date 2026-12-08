import { describe, expect, it } from "vitest";
import { vttToText, vttToTimestamped } from "../src/vtt.js";

const vtt = [
  "WEBVTT",
  "",
  "1",
  "00:00:01.000 --> 00:00:04.000",
  "Open the   settings page",
  "",
  "2",
  "00:01:05.500 --> 00:01:07.000",
  "and press save",
  "",
].join("\n");

describe("vttToText", () => {
  it("drops the header, cue numbers and timings, and collapses whitespace", () => {
    expect(vttToText(vtt)).toBe("Open the settings page and press save");
  });
});

describe("vttToTimestamped", () => {
  it("prefixes each cue's text with its start time to the second", () => {
    expect(vttToTimestamped(vtt)).toBe("[00:00:01] Open the   settings page\n[00:01:05] and press save");
  });
});
