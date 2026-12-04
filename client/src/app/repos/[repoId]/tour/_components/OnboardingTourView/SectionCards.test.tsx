import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { OnboardingTour } from "@devdigest/shared";
import onboarding from "../../../../../../../messages/en/onboarding.json";

const m = vi.hoisted(() => ({ initialize: vi.fn(), parse: vi.fn(), render: vi.fn() }));
vi.mock("mermaid", () => ({ default: m }));

import { ArchitectureSection } from "./_components/ArchitectureSection";
import { CriticalPathsSection } from "./_components/CriticalPathsSection";
import { FirstTasksSection } from "./_components/FirstTasksSection";
import { ReadingPathSection } from "./_components/ReadingPathSection";
import { RunStepsSection } from "./_components/RunStepsSection";
import { SECTION_ORDER } from "./constants";
import { TOUR } from "./testFixtures";

const REPO = "acme/payments-api";

function renderAll(tour: OnboardingTour) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ onboarding }}>
      <ArchitectureSection tour={tour} repoFullName={REPO} title="Architecture overview" />
      <CriticalPathsSection tour={tour} repoFullName={REPO} title="Critical paths" />
      <RunStepsSection tour={tour} title="How to run locally" />
      <ReadingPathSection tour={tour} title="Guided reading path" />
      <FirstTasksSection tour={tour} repoFullName={REPO} title="First tasks" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  m.initialize.mockReset();
  m.parse.mockReset().mockResolvedValue(true);
  m.render.mockReset().mockResolvedValue({ svg: '<svg><g class="node"><text>src/server.ts</text></g><g class="node"><text>db</text></g></svg>' });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("section cards", () => {
  it("renders five expanded cards in order and toggles collapse", () => {
    const { container } = renderAll(TOUR);
    const ids = Array.from(container.querySelectorAll("section")).map((e) => e.id);
    expect(ids).toEqual([...SECTION_ORDER]);
    const toggle = screen.getByRole("button", { name: "Collapse Critical paths" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/App bootstrap/)).toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.queryByText(/App bootstrap/)).toBeNull();
    expect(screen.getByRole("button", { name: "Expand Critical paths" })).toHaveAttribute("aria-expanded", "false");
  });

  it("does not execute scripts or load remote images from the markdown", () => {
    const tour = {
      ...TOUR,
      architecture: { body: "hi <script>window.__pwned=1</script>\n\n![x](https://evil.test/a.png)", diagram: null, note: null },
    };
    const { container } = renderAll(tour);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it("shows the diagram source and a note when the diagram cannot render", async () => {
    m.parse.mockResolvedValue(false);
    renderAll(TOUR);
    expect(await screen.findByText(/could not be rendered/i)).toBeInTheDocument();
    expect(screen.getByText(/A\[src\/server\.ts\]/)).toBeInTheDocument();
  });

  it("opens a file for a known node label only", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { container } = renderAll(TOUR);
    await waitFor(() => expect(container.querySelector("g.node")).not.toBeNull());
    await act(async () => {}); // let the click listener attach after the "ok" state commit
    const nodes = container.querySelectorAll("g.node text");
    fireEvent.click(nodes[1]!); // "db": not a tour path
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(nodes[0]!);
    expect(open).toHaveBeenCalledWith(
      "https://github.com/acme/payments-api/blob/commit9876543/src/server.ts",
      "_blank",
      "noopener,noreferrer",
    );
  });

  it("Open links point at the tour commit in a new tab with encoded segments", () => {
    const tour = { ...TOUR, critical_paths: { items: [{ path: "src/a b/c#d.ts", reason: "r" }], note: null } };
    renderAll(tour);
    const link = screen.getByRole("link", { name: "Open src/a b/c#d.ts on GitHub" });
    expect(link).toHaveAttribute("href", "https://github.com/acme/payments-api/blob/commit9876543/src/a%20b/c%23d.ts");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("shortens long paths and keeps the full path in the tooltip", () => {
    renderAll(TOUR);
    const full = "src/some/very/deeply/nested/folder/structure/with/a/long/path/file.ts";
    const el = screen.getByTitle(full);
    expect(el.textContent).not.toBe(full);
    expect(el.textContent).toContain("file.ts");
  });

  it("copy shows Copied and reverts after 2 seconds", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    renderAll(TOUR);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy command 1" }));
    });
    expect(writeText).toHaveBeenCalledWith("pnpm install");
    expect(screen.getByText("Copied")).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.queryByText("Copied")).toBeNull();
  });

  it("renders reading path and first tasks details", () => {
    renderAll(TOUR);
    expect(screen.getByText(/See the lifecycle/)).toBeInTheDocument();
    expect(screen.getByText("Fix a typo")).toBeInTheDocument();
    expect(screen.getByText("easy")).toBeInTheDocument();
  });

  it("shows each section's note when it is empty", () => {
    const tour: OnboardingTour = {
      ...TOUR,
      architecture: { body: "", diagram: null, note: "note-arch" },
      critical_paths: { items: [], note: "note-crit" },
      run_steps: { items: [], note: "note-run" },
      reading_path: { items: [], note: "note-read" },
      first_tasks: { items: [], note: "note-tasks" },
    };
    renderAll(tour);
    for (const n of ["note-arch", "note-crit", "note-run", "note-read", "note-tasks"]) {
      expect(screen.getByText(n)).toBeInTheDocument();
    }
  });
});
