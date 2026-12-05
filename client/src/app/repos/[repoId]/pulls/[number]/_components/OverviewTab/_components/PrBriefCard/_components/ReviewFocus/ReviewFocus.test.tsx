import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../../../../../messages/en/brief.json";
import { ReviewFocus } from "./ReviewFocus";

afterEach(cleanup);
const wrap = (ui: React.ReactNode) =>
  render(<NextIntlClientProvider locale="en" messages={{ brief }}>{ui}</NextIntlClientProvider>);

describe("ReviewFocus", () => {
  it("shows the empty message and a zero badge", () => {
    wrap(<ReviewFocus items={[]} currentFiles={[]} onNavigate={vi.fn()} />);
    expect(screen.getByText("Nothing in particular to focus on.")).toBeInTheDocument();
    expect(screen.getByText("0 items")).toBeInTheDocument();
  });
  it("navigates only for files in the diff", () => {
    const nav = vi.fn();
    wrap(
      <ReviewFocus
        items={[
          { file: "a.ts", line: 4, reason: "r1" },
          { file: "b.ts", line: 5, reason: "r2" },
        ]}
        currentFiles={["a.ts"]}
        onNavigate={nav}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "a.ts:4" }));
    expect(nav).toHaveBeenCalledWith("a.ts", 4);
    expect(screen.queryByRole("button", { name: "b.ts:5" })).toBeNull();
    expect(screen.getByText("b.ts:5")).toBeInTheDocument();
  });
});
