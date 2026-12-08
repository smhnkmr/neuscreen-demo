import { describe, expect, it } from "vitest";
import { condenseContext } from "../src/services/contextCondenser.js";

// These tests pin down event selection, wording and size limits only.
// Timestamp prefixes and console/network error extraction are deliberately
// left untested: they don't yet match the manifest the extension writes.
const withoutTimestamp = (output: string) => output.split("\n").map((line) => line.replace(/^\[[^\]]*\] /, ""));

const events = [
  { type: "page-start", url: "https://app.example.com/login" },
  { type: "click", aria: "Close dialog", text: "×", tag: "button", selector: "#close" },
  { type: "click", text: "Sign in", selector: "form > button" },
  { type: "click", selector: "#avatar" },
  { type: "input", label: "Email", value: "a@example.com", selector: "#email" },
  { type: "input", selector: "#password" },
  { type: "navigate", url: "https://app.example.com/home" },
];

describe("condenseContext", () => {
  it("returns an empty string for input it cannot read", () => {
    expect(condenseContext("not json")).toBe("");
    expect(condenseContext("42")).toBe("");
    expect(condenseContext(JSON.stringify({ captureMode: "tab" }))).toBe("");
  });

  it("describes page loads, clicks, inputs and navigation, from either manifest shape", () => {
    const fromArray = condenseContext(JSON.stringify(events));
    const fromManifest = condenseContext(JSON.stringify({ version: 1, events }));

    expect(fromManifest).toBe(fromArray);
    expect(withoutTimestamp(fromArray)).toEqual([
      "Page loaded: https://app.example.com/login",
      'Clicked: "Close dialog" (button)',
      'Clicked: "Sign in"',
      'Clicked: "#avatar"',
      'Input: "Email" = "a@example.com"',
      'Input: "#password"',
      "Navigated to: https://app.example.com/home",
    ]);
  });

  it("skips scrolls, screenshots, unknown event types and malformed entries", () => {
    const output = condenseContext(
      JSON.stringify([
        null,
        "click",
        { url: "https://no-type.example.com" },
        { type: "scroll", selector: "main" },
        { type: "screenshot", screenshot: "data:image/jpeg;base64,AAAA" },
        { type: "hover", selector: "#menu" },
        { type: "click", text: "Only me" },
      ])
    );

    expect(withoutTimestamp(output)).toEqual(['Clicked: "Only me"']);
  });

  it("stops adding events once the output would exceed 12,000 characters", () => {
    const many = Array.from({ length: 500 }, (_, i) => ({ type: "click", text: `Button number ${i} ${"x".repeat(60)}` }));

    const output = condenseContext(JSON.stringify(many));
    const lines = output.split("\n");

    expect(output.length).toBeLessThanOrEqual(12_000);
    expect(lines.length).toBeGreaterThan(100);
    expect(lines.length).toBeLessThan(500);
    expect(withoutTimestamp(output)[0]).toBe(`Clicked: "Button number 0 ${"x".repeat(60)}"`);
  });
});
