import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../../../../../messages/en/brief.json";
import { BriefRisks } from "./BriefRisks";

afterEach(cleanup);
const wrap = (ui: React.ReactNode) =>
  render(<NextIntlClientProvider locale="en" messages={{ brief }}>{ui}</NextIntlClientProvider>);

describe("BriefRisks", () => {
  it("shows the empty message", () => {
    wrap(<BriefRisks risks={[]} currentFiles={[]} onNavigate={vi.fn()} />);
    expect(screen.getByText("No notable risks flagged.")).toBeInTheDocument();
  });
  it("expands a row to show the explanation with the full path as title", () => {
    wrap(
      <BriefRisks
        risks={[{ kind: "x", title: "T", explanation: "Because", severity: "high", file_refs: ["a/b.ts"] }]}
        currentFiles={["a/b.ts"]}
        onNavigate={vi.fn()}
      />,
    );
    expect(screen.getByRole("img", { name: "High risk" })).toBeInTheDocument();
    expect(screen.getByTitle("a/b.ts")).toBeInTheDocument();
    expect(screen.queryByText("Because")).toBeNull();
    fireEvent.click(screen.getByText("T"));
    expect(screen.getByText("Because")).toBeInTheDocument();
  });

  const risk = (file_refs: string[]) => ({ kind: "x", title: "T", explanation: "E", severity: "low" as const, file_refs });

  it("G1: an in-diff file is a button calling onNavigate(file) without a line", () => {
    const onNavigate = vi.fn();
    wrap(<BriefRisks risks={[risk(["a/b.ts"])]} currentFiles={["a/b.ts"]} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole("button", { name: "a/b.ts" }));
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith("a/b.ts");
    expect(screen.queryByText("E")).toBeNull();
  });

  it("G2: a file not in the diff is not clickable and carries the notInDiff message", () => {
    const onNavigate = vi.fn();
    wrap(<BriefRisks risks={[risk(["gone.ts"])]} currentFiles={["a/b.ts"]} onNavigate={onNavigate} />);
    expect(screen.queryByRole("button", { name: "gone.ts" })).toBeNull();
    const el = screen.getByTitle(/gone\.ts/);
    expect(el).toHaveAttribute("title", "gone.ts — File not in this PR's diff");
    fireEvent.click(el);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it("G3: renders all file_refs with the full path as title", () => {
    wrap(<BriefRisks risks={[risk(["a/one.ts", "b/two.ts", "c/three.ts"])]} currentFiles={["b/two.ts"]} onNavigate={vi.fn()} />);
    expect(screen.getByTitle("b/two.ts")).toBeInTheDocument();
    expect(screen.getByText("a/one.ts")).toBeInTheDocument();
    expect(screen.getByText("c/three.ts")).toBeInTheDocument();
  });

  it("REQ-55: HTML, markdown links and <img> in title, explanation and path render as text", () => {
    const evil = '<img src=x onerror=alert(1)> [x](javascript:alert(1)) <b>bold</b>';
    wrap(
      <BriefRisks
        risks={[{ kind: "x", title: evil, explanation: evil, severity: "high", file_refs: ["<img src=y>.ts"] }]}
        currentFiles={[]}
        onNavigate={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText(evil));
    expect(screen.getAllByText(evil)).toHaveLength(2);
    expect(screen.getByText("<img src=y>.ts")).toBeInTheDocument();
    expect(document.querySelector("img, b, a")).toBeNull();
  });
});
