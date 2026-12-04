import { describe, it, expect, vi } from "vitest";
import type { ContextDocList } from "@devdigest/shared";
import { pollUntilShaChanges } from "./context-docs";

const list = (sha: string | null): ContextDocList => ({
  repo_id: "r",
  clone_sha: sha,
  synced_at: null,
  globs: [],
  max_doc_tokens: 4000,
  max_run_tokens: 12000,
  truncated: false,
  total_tokens: 0,
  docs: [],
});

describe("pollUntilShaChanges", () => {
  it("stops as soon as clone_sha differs from the value before refresh", async () => {
    const fetchList = vi.fn().mockResolvedValueOnce(list("a")).mockResolvedValueOnce(list("a")).mockResolvedValueOnce(list("b"));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const out = await pollUntilShaChanges(fetchList, "a", { sleep });
    expect(out.clone_sha).toBe("b");
    expect(fetchList).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("gives up after the timeout when the sha never moves", async () => {
    const fetchList = vi.fn().mockResolvedValue(list("a"));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const out = await pollUntilShaChanges(fetchList, "a", { sleep, intervalMs: 2000, timeoutMs: 30_000 });
    expect(out.clone_sha).toBe("a");
    expect(fetchList).toHaveBeenCalledTimes(15);
  });
});
