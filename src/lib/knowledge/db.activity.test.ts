import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { deleteDocument, insertChunks } from "./db";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));
const query = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
});

describe("knowledge activity", () => {
  it("records ready only after chunks succeed, in the same SQL statement as the status transition", async () => {
    query.mockResolvedValueOnce([{ inserted_count: 1 }]).mockResolvedValueOnce([{ id: "document-1" }]);
    await insertChunks("document-1", "workspace-1", "owner-1", [{ content: "private content", tokenCount: 2 }]);
    expect(query).toHaveBeenCalledTimes(2);
    const [readySql, readyArgs] = query.mock.calls[1] as [string, unknown[]];
    expect(readySql).toContain("status = 'ready'");
    expect(readySql).toContain("'knowledge.document.ready'");
    expect(readySql).toContain("actor.role IN ('owner', 'admin')");
    expect(readySql).toContain("FROM changed JOIN logged ON true");
    expect(readySql).not.toContain("private content");
    expect(readyArgs).toEqual([1, "document-1", "workspace-1", "owner-1"]);
  });

  it("cannot return successful ready when no live authorized transition was recorded", async () => {
    query.mockResolvedValueOnce([]);
    await expect(insertChunks("document-1", "workspace-1", "revoked", []))
      .rejects.toThrow("Document could not be marked ready.");
  });

  it("deletes only for a live admin and records the deleted document ID in one statement", async () => {
    query.mockResolvedValueOnce([{ id: "document-1" }]);
    expect(await deleteDocument("document-1", "workspace-1", "owner-1")).toBe(true);
    const [sql, args] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("DELETE FROM chatbot_knowledge_documents");
    expect(sql).toContain("'knowledge.document.deleted'");
    expect(sql).toContain("FROM changed JOIN logged ON true");
    expect(args).toEqual(["document-1", "workspace-1", "owner-1"]);
  });
});
