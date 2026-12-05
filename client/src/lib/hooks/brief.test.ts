import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { usePrBrief, useGenerateBrief } from "./brief";

const BRIEF = {
  summary: "s",
  risks: { risks: [] },
  review_focus: [],
  head_sha: "abc1234",
  generated_at: "2026-12-04T00:00:00Z",
  provider: "openai",
  model: "m",
  tokens_in: 1,
  tokens_out: 2,
  cost_usd: null,
  missing_inputs: [],
};

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function wrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: qc }, children);
}

describe("brief hooks", () => {
  it("does not fetch without a pr id", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderHook(() => usePrBrief(null), { wrapper: wrapper(new QueryClient()) });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("GETs once on mount, POSTs only on mutate, and writes the response into the cache", async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? json({ brief: BRIEF, stale: false, current_head_sha: "abc1234" })
        : json({ brief: null, stale: false, current_head_sha: "abc1234" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => ({ q: usePrBrief("p1"), g: useGenerateBrief("p1") }), {
      wrapper: wrapper(qc),
    });
    await waitFor(() => expect(result.current.q.data).toBeTruthy());
    const calls = () =>
      fetchMock.mock.calls.map((c) => (c[1] as RequestInit | undefined)?.method ?? "GET");
    expect(calls()).toEqual(["GET"]);
    await act(async () => {
      await result.current.g.mutateAsync();
    });
    expect(calls()).toEqual(["GET", "POST"]);
    await waitFor(() => expect(result.current.q.data?.brief).toEqual(BRIEF));
  });
});
