import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { EvalRunSummary } from "@devdigest/shared";
import messages from "../../../../../../../messages/en/eval.json";

const replace = vi.fn();
let runs: EvalRunSummary[] = [];
let connectionLost = false;
let nextCursor: string | null = null;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => "/eval/agents/ag1",
  useSearchParams: () => new URLSearchParams("range=30"),
}));
vi.mock("@/components/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/hooks/agents", () => ({ useAgents: () => ({ data: [{ id: "ag1", name: "Security Reviewer", model: "gpt-4.1" }] }) }));
vi.mock("./_components/TrendChart", () => ({ TrendChart: () => <div>trend</div> }));
vi.mock("./_components/CompareModal", () => ({
  CompareModal: ({ a, b }: { a: string; b: string }) => <div>comparing {a} {b}</div>,
}));
vi.mock("@/lib/hooks/eval", () => ({
  useEvalRuns: () => ({ data: { runs, next_cursor: nextCursor, trend: [] }, isLoading: false, isError: false, refetch: vi.fn() }),
  useEvalCases: () => ({ data: [{ id: "c" }] }),
  useStartEvalRun: () => ({ mutate: vi.fn(), isPending: false }),
  useCancelEvalRun: () => ({ mutate: vi.fn() }),
  useEvalRun: () => ({ data: undefined, connectionLost }),
  useRefreshWhenRunEnds: () => {},
}));

import { AgentEvalDetail } from "./AgentEvalDetail";

afterEach(() => {
  cleanup();
  connectionLost = false;
  nextCursor = null;
  replace.mockClear();
});

const metrics = (precision: number) => ({
  recall: 0.8,
  precision,
  grounding_pass_rate: 1,
  cases_passed: 4,
  cases_scored: 5,
  invalid_citations: 0,
  unlabelled_findings: 0,
});
const run = (id: string, day: string, over: Partial<EvalRunSummary> = {}): EvalRunSummary =>
  ({
    id,
    agent_id: "ag1",
    agent_name: "Security Reviewer",
    status: "succeeded",
    reason: null,
    started_at: `2026-12-${day}T10:00:00.000Z`,
    agent_version: Number(day),
    dataset_version: 1,
    cost_usd: 0.23,
    cost_partial: false,
    progress: { completed: 5, total: 5 },
    metrics: metrics(0.9),
    ...over,
  }) as EvalRunSummary;

function renderDetail() {
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <AgentEvalDetail agentId="ag1" />
    </NextIntlClientProvider>,
  );
}

describe("AgentEvalDetail", () => {
  it("warns about a precision drop between the two latest runs on the same dataset", () => {
    runs = [run("new", "05", { metrics: metrics(0.88) }), run("old", "04", { metrics: metrics(0.93) })];
    renderDetail();
    // 93% → 88% is 5 points lost
    expect(screen.getByRole("alert")).toHaveTextContent("Precision down 5pt");
  });

  it("stays quiet when the dataset changed between the runs", () => {
    runs = [run("new", "05", { metrics: metrics(0.5), dataset_version: 2 }), run("old", "04")];
    renderDetail();
    // different dataset → not comparable → no banner
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("enables Compare only for exactly two finished runs and opens the older-vs-newer pair", () => {
    runs = [run("new", "05"), run("old", "04"), run("c", "03", { status: "cancelled" })];
    renderDetail();
    const compare = screen.getByRole("button", { name: "Compare" });
    // nothing selected
    expect(compare).toBeDisabled();
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[0]!);
    // one selected is still not enough
    expect(compare).toBeDisabled();
    fireEvent.click(boxes[1]!);
    expect(compare).toBeEnabled();
    fireEvent.click(compare);
    // older first
    expect(screen.getByText("comparing old new")).toBeInTheDocument();
  });

  it("does not enable Compare when one selected run was cancelled", () => {
    runs = [run("new", "05"), run("c", "03", { status: "cancelled" })];
    renderDetail();
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[1]!);
    // a cancelled run cannot be compared
    expect(screen.getByRole("button", { name: "Compare" })).toBeDisabled();
  });

  it("pages with the cursor in the URL and shows the connection-lost notice", () => {
    runs = [run("new", "05")];
    nextCursor = "abc";
    connectionLost = true;
    renderDetail();
    // polling failed but data is still shown, with the notice
    expect(screen.getByText("Connection lost — retrying")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Older runs" }));
    // cursor goes to the URL and the range is kept
    expect(replace).toHaveBeenCalledWith("/eval/agents/ag1?range=30&cursor=abc");
  });
});
