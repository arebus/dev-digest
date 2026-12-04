import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import onboarding from "../../../../../../../messages/en/onboarding.json";
import { ShareButton } from "./_components/ShareButton";
import { TOUR } from "./testFixtures";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(anchor: "architecture" | "run" = "run") {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
  render(
    <NextIntlClientProvider locale="en" messages={{ onboarding }}>
      <ShareButton tour={TOUR} repoName="payments-api" activeAnchor={anchor} />
    </NextIntlClientProvider>,
  );
  return writeText;
}

describe("ShareButton", () => {
  it("copies the page link with the active section anchor", () => {
    const writeText = setup("run");
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}${window.location.pathname}#run`);
  });

  it("copies the tour as Markdown", () => {
    const writeText = setup();
    fireEvent.click(screen.getByRole("button", { name: "More share options" }));
    fireEvent.click(screen.getByText("Copy as Markdown"));
    const md = writeText.mock.calls[0]![0] as string;
    expect(md).toContain("# Onboarding for payments-api");
    expect(md).toContain("```mermaid");
  });

  it("downloads a Markdown blob", () => {
    setup();
    const create = vi.fn(() => "blob:x");
    const revoke = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "More share options" }));
    fireEvent.click(screen.getByText("Download Markdown"));
    expect(create).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("blob:x");
  });
});
