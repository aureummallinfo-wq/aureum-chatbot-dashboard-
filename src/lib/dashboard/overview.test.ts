import { describe, expect, it } from "vitest";
import { buildSevenDayTrend, summarizeKnowledge } from "./overview";

describe("dashboard overview helpers", () => {
  it("fills missing days with zero without dropping the seven-day window", () => {
    const trend = buildSevenDayTrend([
      { day: "2026-11-29", count: 2 },
      { day: "2026-12-02", count: "4" },
    ], new Date("2026-12-02T10:00:00.000Z"));

    expect(trend).toHaveLength(7);
    expect(trend[0]).toMatchObject({ date: "2026-11-26", count: 0 });
    expect(trend[3]).toMatchObject({ date: "2026-11-29", count: 2 });
    expect(trend[6]).toMatchObject({ date: "2026-12-02", count: 4 });
  });

  it("summarizes document states and chunk totals", () => {
    expect(summarizeKnowledge([
      { status: "ready", chunk_count: 8, is_live: true },
      { status: "ready", chunk_count: 5, is_live: false },
      { status: "processing", chunk_count: 0, is_live: false },
      { status: "error", chunk_count: 0, is_live: false },
    ])).toEqual({
      total: 4, live: 1, unpublished: 1, processing: 1, error: 1,
      chunks: 13, liveChunks: 8,
    });
  });
});
