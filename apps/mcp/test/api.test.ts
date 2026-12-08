import { describe, expect, it } from "vitest";
import { extractSlug } from "../src/api.js";

describe("extractSlug", () => {
  it("accepts a recording URL or a bare slug", () => {
    expect(extractSlug("https://www.neuscreen.app/v/abc123")).toBe("abc123");
    expect(extractSlug("http://localhost:3000/v/AbC_-123?t=5")).toBe("AbC_-123");
    expect(extractSlug("https://www.neuscreen.app/v/abcd1234/")).toBe("abcd1234");
    expect(extractSlug("  abcd1234  ")).toBe("abcd1234");
  });

  it("rejects anything else", () => {
    for (const input of ["", "abc", "not a slug!", "https://www.neuscreen.app/dashboard"]) {
      expect(() => extractSlug(input), input).toThrow(/Invalid recording URL or slug/);
    }
  });
});
