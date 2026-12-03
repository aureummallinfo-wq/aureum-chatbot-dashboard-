import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { chunkText } from "./chunker";
import { insertChunks } from "./db";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("bounded knowledge chunk writes", () => {
  it("stores a 5 MB source in bounded authorized batches before marking the draft ready", async () => {
    const chunks = chunkText("a".repeat(5 * 1024 * 1024));
    query.mockImplementation(async (sql: string, args: unknown[]) => {
      if (sql.includes("jsonb_to_recordset")) {
        return [{ inserted_count: JSON.parse(args[3] as string).length }];
      }
      return [{ id: "document-1" }];
    });
    await insertChunks("document-1", "workspace-1", "owner-1", chunks);
    const calls = query.mock.calls as Array<[string, unknown[]]>;
    expect(calls.length).toBeGreaterThan(10);
    expect(calls.length).toBeLessThan(100);
    const batches = calls.slice(0, -1);
    const indices = batches.flatMap(([, args]) => {
      const payload = args[3] as string;
      expect(Buffer.byteLength(payload, "utf8")).toBeLessThanOrEqual(192 * 1024);
      const rows = JSON.parse(payload) as Array<{ chunk_index: number; content: string }>;
      expect(rows.length).toBeLessThanOrEqual(96);
      expect(rows.every((row) => row.content.length <= 1500)).toBe(true);
      return rows.map((row) => row.chunk_index);
    });
    expect(indices).toEqual(chunks.map((_, index) => index));
    expect(batches[0][0]).toContain("d.review_status = 'draft'");
    expect(batches[0][0]).toContain("actor.role IN ('owner', 'admin')");
    expect(batches[0][0]).toContain("FOR SHARE OF d");
    expect(calls.at(-1)?.[0]).toContain("status = 'ready'");
  });

  it("stops before ready when a guarded batch inserts no rows", async () => {
    query.mockResolvedValueOnce([{ inserted_count: 0 }]);
    await expect(insertChunks("document-1", "workspace-1", "revoked", [{ content: "Aureum", tokenCount: 2 }]))
      .rejects.toThrow("could not be stored");
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("rejects an oversized direct chunk before touching the database", async () => {
    await expect(insertChunks("document-1", "workspace-1", "owner-1", [
      { content: "a".repeat(1501), tokenCount: 376 },
    ])).rejects.toThrow("exceeds the size limit");
    expect(query).not.toHaveBeenCalled();
  });
});
