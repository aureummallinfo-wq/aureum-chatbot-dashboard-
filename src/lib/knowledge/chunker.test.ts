import { describe, expect, it } from "vitest";
import { chunkText } from "./chunker";

describe("knowledge chunk boundaries", () => {
  it("hard-splits a 5 MB unpunctuated source into bounded overlapping chunks", () => {
    const input = "a".repeat(5 * 1024 * 1024);
    const chunks = chunkText(input);
    expect(chunks.length).toBeGreaterThan(3000);
    expect(chunks.length).toBeLessThan(5000);
    expect(chunks.every((chunk) => chunk.content.length > 0 && chunk.content.length <= 1500)).toBe(true);
    expect(chunks.every((chunk) => chunk.tokenCount === Math.ceil(chunk.content.length / 4))).toBe(true);
    expect(chunks[0].content).toBe("a".repeat(1500));
    expect(chunks.at(-1)?.content.endsWith("a")).toBe(true);
  });

  it("does not split an emoji at either a chunk end or overlap start", () => {
    const cases = [
      "a".repeat(1499) + "😀" + "b".repeat(1600),
      "a".repeat(1299) + "😀" + "b".repeat(1600),
    ];
    for (const input of cases) {
      const chunks = chunkText(input);
      expect(chunks.some((chunk) => chunk.content.includes("😀"))).toBe(true);
      expect(chunks.every((chunk) => chunk.content.length <= 1500)).toBe(true);
      expect(chunks.every((chunk) =>
        !/[\\uD800-\\uDBFF](?![\\uDC00-\\uDFFF])|(?<![\\uD800-\\uDBFF])[\\uDC00-\\uDFFF]/.test(chunk.content)
      )).toBe(true);
    }
  });

  it("prefers paragraph and sentence boundaries, preserving Unicode surrogate pairs", () => {
    const input = "Intro ".repeat(210) + "\n\n" + "Aureum information. ".repeat(90)
      + "✨" + "آخر".repeat(800);
    const chunks = chunkText(input);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((chunk) => chunk.content.length <= 1500)).toBe(true);
    expect(chunks.some((chunk) => chunk.content.includes("✨"))).toBe(true);
    expect(chunks.every((chunk) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(chunk.content))).toBe(true);
  });
});
