import { describe, expect, it } from "vitest";
import { condenseContext } from "../src/services/contextCondenser.js";

// Most tests pin down event selection, wording and size limits only. The
// "extension manifest" tests use the shape apps/extension writes: `t` in
// milliseconds, console errors and network calls under `response`.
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

  it("prefixes each line with its offset in the recording, from the extension's millisecond `t`", () => {
    const output = condenseContext(
      JSON.stringify({
        version: 1,
        events: [
          { t: 0, type: "page-start", url: "https://shop.example.com/" },
          { t: 12_345, type: "click", text: "Add to cart" },
          { t: 118_000, type: "navigate", url: "https://shop.example.com/checkout" },
        ],
      })
    );

    expect(output.split("\n")).toEqual([
      "[0.0s] Page loaded: https://shop.example.com/",
      '[12.3s] Clicked: "Add to cart"',
      "[118.0s] Navigated to: https://shop.example.com/checkout",
    ]);
  });

  it("calls out console errors and failed network requests recorded by the extension", () => {
    const output = condenseContext(
      JSON.stringify({
        version: 1,
        events: [
          {
            t: 40_000,
            type: "click",
            text: "Add to cart",
            response: {
              consoleErrors: ["TypeError: Cannot read properties of undefined (reading 'price')"],
              networkCalls: [
                { url: "https://shop.example.com/api/cart", method: "POST", status: 500, durationMs: 120 },
                { url: "https://shop.example.com/api/stock", method: "GET", status: 200, durationMs: 40 },
              ],
            },
          },
          { t: 41_500, type: "console", response: { consoleErrors: ["Uncaught (in promise) Error: checkout failed"] } },
          { t: 42_000, type: "network", response: { networkCalls: [{ url: "https://shop.example.com/api/ok", method: "GET", status: 204 }] } },
          { t: 43_000, type: "network", response: { networkCalls: [{ url: "https://cdn.example.com/x.js", method: "GET", status: 0 }] } },
          { t: 44_000, type: "scroll", position: { x: 0, y: 300 }, response: { consoleErrors: ["ReferenceError: total is not defined"] } },
        ],
      })
    );

    expect(output.split("\n")).toEqual([
      '[40.0s] Clicked: "Add to cart"',
      "[40.0s] Console error: TypeError: Cannot read properties of undefined (reading 'price')",
      "[40.0s] Network error: POST https://shop.example.com/api/cart → 500",
      "[41.5s] Console error: Uncaught (in promise) Error: checkout failed",
      "[43.0s] Network error: GET https://cdn.example.com/x.js → request failed",
      "[44.0s] Console error: ReferenceError: total is not defined",
    ]);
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
