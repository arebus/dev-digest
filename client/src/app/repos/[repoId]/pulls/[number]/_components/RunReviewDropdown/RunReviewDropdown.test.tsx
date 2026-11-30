import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../../../../../../messages/en/prReview.json";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
let agents: { id: string; name: string; model: string; enabled: boolean }[] = [];
vi.mock("../../../../../../../lib/hooks/agents", () => ({
  useAgents: () => ({ data: agents }),
}));
vi.mock("../../../../../../../lib/hooks/reviews", () => ({
  useRunReview: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { RunReviewDropdown } from "./RunReviewDropdown";

const SECURITY = { id: "a1", name: "Security", model: "gpt-4.1", enabled: true };
const PERFORMANCE = { id: "a2", name: "Performance", model: "gpt-4.1", enabled: false };

beforeEach(() => {
  agents = [SECURITY, PERFORMANCE];
});
afterEach(cleanup);

function openMenu() {
  renderWithIntl(<RunReviewDropdown prId="pr1" />);
  fireEvent.click(screen.getByText("Run Review"));
}

function renderWithIntl(ui: React.ReactElement) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ prReview: messages }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("RunReviewDropdown (smoke)", () => {
  it("renders the trigger label", () => {
    renderWithIntl(<RunReviewDropdown prId="pr1" />);
    expect(screen.getByText("Run Review")).toBeInTheDocument();
  });

  it("offers only enabled agents", () => {
    openMenu();
    expect(screen.getByText("Security")).toBeInTheDocument();
    expect(screen.getByText("Run all enabled agents")).toBeInTheDocument();
    expect(screen.queryByText("Performance")).not.toBeInTheDocument();
  });

  it("points to the Agents page when every agent is disabled", () => {
    agents = [PERFORMANCE];
    openMenu();
    expect(screen.getByText("No enabled agents — enable one")).toBeInTheDocument();
    expect(screen.queryByText("Run all enabled agents")).not.toBeInTheDocument();
    expect(screen.queryByText("No agents yet — create one")).not.toBeInTheDocument();
  });
});
