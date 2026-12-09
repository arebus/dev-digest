import { describe, it, expect, afterEach, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { useEvalRun, useEvalCases, runRefetchInterval, retryTransient, evalKeys } from "./eval";
import { ApiError } from "../api";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

function wrapper(qc: QueryClient) {
  return ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client: qc }, children);
}

describe("eval hooks", () => {
  it("polls every 2 s only while the run is running", () => {
    // running → poll
    expect(runRefetchInterval("running")).toBe(2000);
    // finished or unknown → stop polling
    expect(runRefetchInterval("succeeded")).toBe(false);
    expect(runRefetchInterval(undefined)).toBe(false);
  });

  it("retries network errors, 5xx and 429 but not other HTTP answers", () => {
    // status 0 = network failure
    expect(retryTransient(0, new ApiError("x", 0, "network_error"))).toBe(true);
    // server error and rate limit are transient
    expect(retryTransient(1, new ApiError("x", 503))).toBe(true);
    expect(retryTransient(1, new ApiError("x", 429))).toBe(true);
    // a 404 is final
    expect(retryTransient(0, new ApiError("x", 404))).toBe(false);
    // the budget is 3 attempts
    expect(retryTransient(3, new ApiError("x", 503))).toBe(false);
  });

  it("does not fetch cases without an agent id", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderHook(() => useEvalCases(null), { wrapper: wrapper(new QueryClient()) });
    // no id → no request
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the last run data and flags connectionLost when a refetch fails", async () => {
    const RUN = { id: "r1", status: "succeeded", results: [] };
    const fetchMock = vi.fn().mockImplementationOnce(() => json(RUN)).mockImplementation(() => json({ error: { code: "x" } }, 400));
    vi.stubGlobal("fetch", fetchMock);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderHook(() => useEvalRun("r1"), { wrapper: wrapper(qc) });
    await waitFor(() => expect(result.current.data).toBeTruthy());
    // healthy so far
    expect(result.current.connectionLost).toBe(false);
    await qc.refetchQueries({ queryKey: evalKeys.run("r1") });
    await waitFor(() => expect(result.current.connectionLost).toBe(true));
    // the previous data is still shown
    expect(result.current.data).toEqual(RUN);
  });
});
