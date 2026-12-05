import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../../../../../messages/en/brief.json";
import prReview from "../../../../../../../../../../../../messages/en/prReview.json";
import { BriefMeta } from "./BriefMeta";

afterEach(cleanup);

describe("BriefMeta", () => {
  it("shows model, tokens and cost", () => {
    render(
      <NextIntlClientProvider locale="en" messages={{ brief, prReview }}>
        <BriefMeta
          brief={{
            summary: "",
            risks: { risks: [] },
            review_focus: [],
            head_sha: "a",
            generated_at: "2026-12-04T00:00:00Z",
            provider: "p",
            model: "gpt-x",
            tokens_in: 100,
            tokens_out: 20,
            cost_usd: 0.014,
            missing_inputs: [],
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Model gpt-x")).toBeInTheDocument();
    expect(screen.getByText("100 in, 20 out")).toBeInTheDocument();
    expect(screen.getByText(/\$0\.014/)).toBeInTheDocument();
  });
});
