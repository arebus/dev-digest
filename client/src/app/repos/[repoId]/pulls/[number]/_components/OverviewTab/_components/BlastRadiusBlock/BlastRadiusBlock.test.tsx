import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import type { BlastRadius } from "@devdigest/shared";
import blast from "../../../../../../../../../../messages/en/blast.json";
import { BLAST_POLL_MS } from "@/lib/hooks/blast";
import { BlastRadiusBlock } from "./BlastRadiusBlock";

const BLAST: BlastRadius = {
  changed_symbols: [
    { name: "toDto", file: "src/helpers.ts", kind: "function" },
    { name: "unused", file: "src/helpers.ts", kind: "function" },
  ],
  downstream: [
    {
      symbol: "toDto",
      callers: [
        {
          name: "list",
          file: "src/[id]/routes.ts",
          line: 12,
          endpoints: ["GET /things"],
          crons: ["nightly-sync"],
        },
      ],
      endpoints_affected: ["GET /things"],
      crons_affected: ["nightly-sync"],
    },
  ],
  summary: "2 symbols · 1 caller · 1 endpoint · 1 cron",
  degraded: false,
  reason: null,
};

const EMPTY: BlastRadius = {
  ...BLAST,
  downstream: [],
  degraded: true,
  reason: "no_data",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Serves `blasts` in order (the last one repeats) and accepts the resync POST. */
function stubFetch(...blasts: (BlastRadius | Response)[]) {
  const calls: string[] = [];
  let reads = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${new URL(url).pathname}`);
      if (init?.method === "POST") return json({ status: "accepted" }, 202);
      const next = blasts[Math.min(reads++, blasts.length - 1)]!;
      return next instanceof Response ? next.clone() : json(next);
    }),
  );
  return calls;
}

function renderBlock(repoFullName: string | null = "acme/api") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <NextIntlClientProvider locale="en" messages={{ blast }}>
        <BlastRadiusBlock prId="pr1" repoId="r1" repoFullName={repoFullName} headSha="abc123" />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

const stat = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("BlastRadiusBlock", () => {
  it("shows counts and chips, and links callers once a symbol is expanded", async () => {
    const calls = stubFetch(BLAST);
    renderBlock();

    const toggle = await screen.findByRole("button", { name: /toDto/ });
    expect(calls).toEqual(["GET /pulls/pr1/blast"]);
    expect(["symbols", "callers", "endpoints", "cron/jobs"].map(stat)).toEqual(["2", "1", "1", "1"]);
    expect(screen.getByText("1 caller")).toBeDefined();
    // Collapsed by default, with the chips still visible.
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByText("GET /things")).toBeDefined();
    expect(screen.getByText("nightly-sync")).toBeDefined();
    expect(screen.queryByText(/Best-effort/)).toBeNull();

    fireEvent.click(toggle);

    const link = screen.getByRole("link", { name: "src/[id]/routes.ts:12" });
    expect(link.getAttribute("href")).toBe(
      "https://github.com/acme/api/blob/abc123/src/%5Bid%5D/routes.ts#L12",
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("shows callers as plain text while the repo name is unknown", async () => {
    stubFetch(BLAST);
    renderBlock(null);

    fireEvent.click(await screen.findByRole("button", { name: /toDto/ }));

    expect(screen.getByText("src/[id]/routes.ts:12")).toBeDefined();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("switches to the graph, links its callers to GitHub and back to the tree", async () => {
    stubFetch(BLAST);
    renderBlock();

    const tree = await screen.findByRole("button", { name: "Tree" });
    const graph = screen.getByRole("button", { name: "Graph" });
    expect(tree.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("img", { name: "Blast radius graph" })).toBeNull();

    fireEvent.click(graph);

    expect(graph.getAttribute("aria-pressed")).toBe("true");
    const svg = screen.getByRole("img", { name: "Blast radius graph" });
    expect(svg.getAttribute("viewBox")).toBe("0 0 900 88");
    expect(screen.queryByRole("button", { name: /toDto/ })).toBeNull();
    for (const label of ["changed symbol", "callers", "endpoints affected", "crons affected"]) {
      expect(screen.getByRole("list").textContent).toContain(label);
    }
    const link = screen.getByRole("link", { name: /list/ });
    expect(link.getAttribute("href")).toBe(
      "https://github.com/acme/api/blob/abc123/src/%5Bid%5D/routes.ts#L12",
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");

    fireEvent.click(tree);

    expect(screen.queryByRole("img", { name: "Blast radius graph" })).toBeNull();
    expect(screen.getByRole("button", { name: /toDto/ })).toBeDefined();
  });

  it("draws plain caller nodes while the repo name is unknown", async () => {
    stubFetch(BLAST);
    renderBlock(null);

    fireEvent.click(await screen.findByRole("button", { name: "Graph" }));

    expect(screen.getByText("list")).toBeDefined();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says there is nothing to graph without downstream callers", async () => {
    stubFetch(EMPTY);
    renderBlock();

    fireEvent.click(await screen.findByRole("button", { name: "Graph" }));

    expect(screen.getByText("No downstream callers to graph.")).toBeDefined();
    expect(screen.queryByRole("img", { name: "Blast radius graph" })).toBeNull();
  });

  it("resyncs degraded data and polls until it is no longer degraded", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls = stubFetch(EMPTY, EMPTY, BLAST);
    renderBlock();

    expect(await screen.findByText("Best-effort · no index data")).toBeDefined();
    expect(screen.getByText("2 changed symbol(s), no downstream callers found.")).toBeDefined();
    // No polling before a resync.
    await act(() => vi.advanceTimersByTimeAsync(BLAST_POLL_MS * 2));
    expect(calls).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Resync" }));
    await act(() => vi.advanceTimersByTimeAsync(BLAST_POLL_MS * 2));

    expect(calls).toContain("POST /repos/r1/resync");
    expect(await screen.findByRole("button", { name: /toDto/ })).toBeDefined();
    expect(screen.queryByText(/Best-effort/)).toBeNull();

    const settled = calls.length;
    await act(() => vi.advanceTimersByTimeAsync(BLAST_POLL_MS * 2));
    expect(calls).toHaveLength(settled);
  });

  it("offers no resync when indexing is turned off", async () => {
    stubFetch({ ...EMPTY, reason: "flag_off" });
    renderBlock();

    expect(await screen.findByText("Best-effort · indexing is turned off")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Resync" })).toBeNull();
  });

  it("reports a load error and retries", async () => {
    stubFetch(json({ error: { code: "internal_error", message: "boom" } }, 500), BLAST);
    renderBlock();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Couldn't load the blast radius.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("button", { name: /toDto/ })).toBeDefined();
  });
});
