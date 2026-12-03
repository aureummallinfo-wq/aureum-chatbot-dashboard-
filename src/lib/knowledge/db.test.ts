import { describe, expect, it, vi } from "vitest";
import { getSqlExecutor } from "@/lib/db/neon";
import { searchChunks } from "./db";

vi.mock("@/lib/db/neon", () => ({ getSqlExecutor: vi.fn() }));

describe("workspace knowledge search", () => {
  it("does not turn wildcard punctuation into an arbitrary document match", async () => {
    const query = vi.fn().mockResolvedValue([]);
    vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
    expect(await searchChunks("ws-a", "%%% ___ \\")).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it("retains Urdu words as literal search terms and scopes both joined tables", async () => {
    const query = vi.fn().mockResolvedValue([]);
    vi.mocked(getSqlExecutor).mockReturnValue({ query } as never);
    await searchChunks("ws-a", "اسٹوڈیو قیمت");
    expect(query).toHaveBeenCalledOnce();
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("c.workspace_id = $1");
    expect(sql).toContain("d.workspace_id = $1");
    expect(params).toEqual(["ws-a", "%اسٹوڈیو%", "%قیمت%", 5]);
  });
});
