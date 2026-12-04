import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import brief from "../../../../../../../../../../messages/en/brief.json";
import prReview from "../../../../../../../../../../messages/en/prReview.json";
import { PrBriefCard } from "./PrBriefCard";
import type { LatestCompletedReview } from "../../helpers";

const LATEST = {
  review: {
    id: "r", pr_id: "p1", agent_id: "a", run_id: "run1", kind: "review", verdict: "request_changes",
    summary: "Review summary", score: 61, model: null, created_at: "2026-01-01T00:00:00Z", findings: [],
  },
  run: { run_id: "run1", status: "done", cost_usd: 0.014, tokens_in: 8200, tokens_out: 1300 },
  blockers: 0,
} as unknown as LatestCompletedReview;

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const BRIEF = {
  summary: "<b>Adds webhooks</b>",
  risks: {
    risks: [
      { kind: "security", title: "Plain key", explanation: "Key is committed", severity: "high", file_refs: ["src/config.ts"] },
    ],
  },
  review_focus: [
    { file: "src/config.ts", line: 12, reason: "live key" },
    { file: "gone.ts", line: 3, reason: "elsewhere" },
  ],
  head_sha: "abc1234def",
  generated_at: "2026-12-04T00:00:00Z",
  provider: "openai",
  model: "gpt-x",
  tokens_in: 100,
  tokens_out: 20,
  cost_usd: 0.014,
  missing_inputs: [{ input: "blast", status: "degraded", reason: "no_data" }],
};

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

function setup(fetchMock: ReturnType<typeof vi.fn>, onNavigate = vi.fn(), latest: LatestCompletedReview | null = null) {
  vi.stubGlobal("fetch", fetchMock);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ brief, prReview }}>
        <PrBriefCard prId="p1" currentFiles={["src/config.ts"]} onNavigate={onNavigate} latest={latest}>
          <div>columns-slot</div>
        </PrBriefCard>
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
  return onNavigate;
}

describe("PrBriefCard", () => {
  it("offers Generate when there is no brief and shows the result after it", async () => {
    const fetchMock = vi.fn((_u: string, init?: RequestInit) =>
      init?.method === "POST"
        ? json({ brief: BRIEF, stale: false, current_head_sha: "abc1234def" })
        : json({ brief: null, stale: false, current_head_sha: "abc1234def" }),
    );
    setup(fetchMock);
    fireEvent.click(await screen.findByRole("button", { name: /Generate brief/ }));
    expect(await screen.findByText("<b>Adds webhooks</b>")).toBeInTheDocument();
    expect(document.querySelector("b")).toBeNull();
  });

  it("renders risks, focus, missing inputs, stale badge and navigates on click", async () => {
    const onNavigate = setup(
      vi.fn(() => json({ brief: BRIEF, stale: true, current_head_sha: "9999999zzz" })),
    );
    expect(await screen.findByText(/Outdated: brief for abc1234, PR is now at 9999999/)).toBeInTheDocument();
    expect(screen.getByText("Plain key")).toBeInTheDocument();
    expect(screen.queryByText("Key is committed")).toBeNull();
    fireEvent.click(screen.getByText("Plain key"));
    expect(screen.getByText("Key is committed")).toBeInTheDocument();
    expect(screen.getByText("Blast radius (partial): no_data")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "src/config.ts:12" }));
    expect(onNavigate).toHaveBeenCalledWith("src/config.ts", 12);
    // a file outside the diff is not a button
    expect(screen.queryByRole("button", { name: "gone.ts:3" })).toBeNull();
  });

  it("shows a load error with retry", async () => {
    setup(vi.fn(() => json({ error: { code: "x", message: "boom" } }, 500)));
    expect(await screen.findByText("Couldn't load the brief.")).toBeInTheDocument();
  });

  it("keeps the previous brief and shows the settings hint when the model is unavailable", async () => {
    const fetchMock = vi.fn((_u: string, init?: RequestInit) =>
      init?.method === "POST"
        ? json({ error: { code: "brief_model_unavailable", message: "no" } }, 409)
        : json({ brief: BRIEF, stale: false, current_head_sha: "abc1234def" }),
    );
    setup(fetchMock);
    await screen.findByText("Plain key");
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/No model is configured/));
    expect(screen.getByText("Plain key")).toBeInTheDocument();
  });

  it("REQ-50: refresh shows loading while the previous brief stays visible", async () => {
    let release: (v: Response) => void = () => {};
    const pending = new Promise<Response>((r) => (release = r));
    const fetchMock = vi.fn((_u: string, init?: RequestInit) =>
      init?.method === "POST" ? pending : json({ brief: BRIEF, stale: false, current_head_sha: "abc1234def" }),
    );
    setup(fetchMock);
    await screen.findByText("Plain key");
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Refresh/ })).toBeDisabled());
    expect(screen.getByText("Plain key")).toBeInTheDocument();
    release(new Response(JSON.stringify({ brief: BRIEF, stale: false, current_head_sha: "abc1234def" }), { status: 200, headers: { "content-type": "application/json" } }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Refresh/ })).not.toBeDisabled());
  });

  it("REQ-52: retry after a failed generate refetches (POST again)", async () => {
    const fetchMock = vi.fn((_u: string, init?: RequestInit) =>
      init?.method === "POST"
        ? json({ error: { code: "x", message: "no" } }, 500)
        : json({ brief: BRIEF, stale: false, current_head_sha: "abc1234def" }),
    );
    setup(fetchMock);
    await screen.findByText("Plain key");
    fireEvent.click(screen.getByRole("button", { name: /Refresh/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Retry/ }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([, i]) => (i as RequestInit | undefined)?.method === "POST")).toHaveLength(2),
    );
  });

  it("U1: with a review the banner shows the brief summary once, not the review summary", async () => {
    setup(vi.fn(() => json({ brief: BRIEF, stale: false, current_head_sha: "abc1234def" })), vi.fn(), LATEST);
    expect(await screen.findAllByText("<b>Adds webhooks</b>")).toHaveLength(1);
    expect(screen.queryByText("Review summary")).toBeNull();
    expect(screen.getByText("Request changes")).toBeInTheDocument();
  });

  it("U1: without a brief the banner keeps the review summary", async () => {
    setup(vi.fn(() => json({ brief: null, stale: false, current_head_sha: "abc1234def" })), vi.fn(), LATEST);
    expect(await screen.findByText("Review summary")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generate brief/ })).toBeInTheDocument();
  });

  it("U1: brief without a review shows the summary once", async () => {
    setup(vi.fn(() => json({ brief: BRIEF, stale: false, current_head_sha: "abc1234def" })));
    expect(await screen.findAllByText("<b>Adds webhooks</b>")).toHaveLength(1);
  });

  it("U2: columns sit between the summary and Review focus", async () => {
    setup(vi.fn(() => json({ brief: BRIEF, stale: false, current_head_sha: "abc1234def" })));
    const summary = await screen.findByText("<b>Adds webhooks</b>");
    const cols = screen.getByText("columns-slot");
    const focus = screen.getByText(/Review focus/i);
    expect(summary.compareDocumentPosition(cols) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cols.compareDocumentPosition(focus) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
