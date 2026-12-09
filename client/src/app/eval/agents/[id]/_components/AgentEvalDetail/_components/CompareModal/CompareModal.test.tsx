import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../../messages/en/eval.json";

let sameDataset = true;

const header = (over: Record<string, unknown>) => ({
  agent_version: 6,
  provider: "openai",
  model: "gpt-4.1",
  strategy: "single-pass",
  dataset_version: 1,
  trials: 1,
  skills: [],
  cost_usd: 0.21,
  cost_partial: false,
  metrics: { recall: 0.78, precision: 0.93, grounding_pass_rate: 0.94 },
  ...over,
});

vi.mock("@/lib/hooks/eval", () => ({
  useEvalCompare: () => ({
    isError: false,
    data: {
      a: header({}),
      b: header({ agent_version: 7, cost_usd: 0.23, metrics: { recall: 0.82, precision: 0.91, grounding_pass_rate: 0.95 } }),
      delta: { recall: 4, precision: -2, grounding_pass_rate: 1, cost_usd: 0.02 },
      same_dataset: sameDataset,
    },
  }),
  useEvalRun: (id: string) => ({
    data: { system_prompt: id === "a" ? "Be strict.\nCheck secrets." : "Be strict.\nCheck secrets.\n<b>Flag unused imports.</b>" },
  }),
}));

import { CompareModal } from "./CompareModal";

afterEach(cleanup);

function renderModal() {
  render(
    <NextIntlClientProvider locale="en" messages={{ eval: messages }}>
      <CompareModal a="a" b="b" onClose={() => {}} />
    </NextIntlClientProvider>,
  );
}

describe("CompareModal", () => {
  it("shows old → new values with deltas and a literal prompt diff", () => {
    renderModal();
    // title carries both agent versions
    expect(screen.getByText("Compare runs · v6 → v7")).toBeInTheDocument();
    // recall 78% → 82% with +4pt, precision shows a drop
    expect(screen.getByText("78% → 82%")).toBeInTheDocument();
    expect(screen.getByText("▼ 2pt")).toBeInTheDocument();
    // the added prompt line is shown as plain text, markup not interpreted
    expect(screen.getByText("+ <b>Flag unused imports.</b>")).toHaveAttribute("data-diff", "add");
    // no dataset warning for the same dataset
    expect(screen.queryByText(/Different case sets/)).toBeNull();
  });

  it("warns when the runs used different datasets", () => {
    sameDataset = false;
    renderModal();
    // the deltas are not directly comparable
    expect(screen.getByRole("alert")).toHaveTextContent("Different case sets — metrics are not directly comparable");
    sameDataset = true;
  });
});
