import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../messages/en/brief.json";
import prReview from "../../../../../../../../messages/en/prReview.json";

const api = vi.hoisted(() => ({ reviews: [] as unknown[], runs: [] as unknown[] }));
vi.mock("@/lib/hooks/reviews", () => ({
  usePrReviews: () => ({ data: api.reviews }),
  usePrRuns: () => ({ data: api.runs }),
}));
vi.mock("../IntentCard", () => ({ IntentCard: () => <div>intent-card</div> }));
vi.mock("./_components/BlastRadiusBlock", () => ({ BlastRadiusBlock: () => <div>blast-block</div> }));
vi.mock("./_components/PrBriefCard", () => ({
  PrBriefCard: ({ children, latest }: { children: React.ReactNode; latest: unknown }) => (
    <div>
      brief-card
      <span>{latest ? "has-latest" : "no-latest"}</span>
      {children}
    </div>
  ),
}));

import { OverviewTab } from "./OverviewTab";

const renderTab = () =>
  render(
    <NextIntlClientProvider locale="en" messages={{ brief, prReview }}>
      <OverviewTab
        prId="p1"
        prBody="body text"
        repoId="r1"
        repoFullName="a/b"
        headSha="abc"
        files={[]}
        onNavigate={vi.fn()}
      />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  api.reviews = [];
  api.runs = [];
});
afterEach(cleanup);

describe("OverviewTab", () => {
  it("renders the brief, intent and blast blocks, and no banner without a completed review", () => {
    renderTab();
    expect(screen.getByText("brief-card")).toBeInTheDocument();
    expect(screen.getByText("intent-card")).toBeInTheDocument();
    expect(screen.getByText("blast-block")).toBeInTheDocument();
    expect(screen.queryByText("Request changes")).toBeNull();
  });

  it("passes the latest completed review to the brief section (banner lives inside it)", () => {
    api.reviews = [
      {
        id: "r", pr_id: "p1", agent_id: "a", run_id: "run1", kind: "review",
        verdict: "request_changes", summary: "Banner summary", score: 61, model: null,
        created_at: "2026-01-01T00:00:00Z", findings: [],
      },
    ];
    api.runs = [{ run_id: "run1", status: "done", cost_usd: 0.014, tokens_in: 8200, tokens_out: 1300 }];
    renderTab();
    expect(screen.getByText("has-latest")).toBeInTheDocument();
  });
});
