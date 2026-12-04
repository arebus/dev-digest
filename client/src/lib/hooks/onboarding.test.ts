import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, act, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { useOnboardingTour, useGenerateOnboardingTour, retryNetworkOnly } from "./onboarding";
import { ApiError } from "../api";

const READINESS = {
  cloned: true,
  index_status: "full",
  files_indexed: 3,
  index_sha: "abc",
  stale: false,
  model: { provider: "openai", model: "m" },
};
const TOUR = { mode: "full", commit_sha: "c1" };

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function wrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

describe("onboarding hooks", () => {
  it("does not fetch for the placeholder repo id", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient();
    renderHook(() => useOnboardingTour("_"), { wrapper: wrapper(qc) });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("generate success writes the new tour into the cached response", async () => {
    let stored: unknown = null;
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        stored = TOUR;
        return json({ tour: TOUR, attempt: { outcome: "full", status_reasons: [] } });
      }
      return json({ tour: stored, readiness: READINESS });
    });
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient();
    const { result } = renderHook(() => ({ q: useOnboardingTour("r1"), g: useGenerateOnboardingTour("r1") }), {
      wrapper: wrapper(qc),
    });
    await waitFor(() => expect(result.current.q.data).toBeTruthy());
    await act(async () => {
      await result.current.g.mutateAsync();
    });
    await waitFor(() => expect(result.current.q.data?.tour).toEqual(TOUR));
  });

  it("does not retry HTTP errors, retries plain network failures", () => {
    expect(retryNetworkOnly(0, new ApiError("conflict", 409, "repo_not_ready"))).toBe(false);
    expect(retryNetworkOnly(0, new TypeError("boom"))).toBe(true);
    expect(retryNetworkOnly(2, new TypeError("boom"))).toBe(false);
  });
});
