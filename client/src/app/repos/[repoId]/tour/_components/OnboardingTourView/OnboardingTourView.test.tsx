import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { OnboardingReadiness, OnboardingTour, OnboardingTourResponse } from "@devdigest/shared";
import onboarding from "../../../../../../../messages/en/onboarding.json";

const nav = vi.hoisted(() => ({ repoId: "r1" }));
const repo = vi.hoisted(() => ({ activeRepo: { id: "r1", full_name: "acme/payments-api" } as unknown }));
const crumbs = vi.hoisted(() => ({ value: [] as { label: string }[] }));
const mm = vi.hoisted(() => ({ initialize: vi.fn(), parse: vi.fn(), render: vi.fn() }));

vi.mock("mermaid", () => ({ default: mm }));
vi.mock("next/navigation", () => ({ useParams: () => ({ repoId: nav.repoId }) }));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: nav.repoId, activeRepo: repo.activeRepo }) }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ crumb, children }: { crumb: { label: string }[]; children: React.ReactNode }) => {
    crumbs.value = crumb;
    return <div>{children}</div>;
  },
}));

import { OnboardingTourView } from "./OnboardingTourView";
import { READINESS, TOUR } from "./testFixtures";

interface Call {
  method: string;
  url: string;
}
let calls: Call[];
let getStatus: number;
let response: OnboardingTourResponse;
let generate: () => Promise<Response>;

const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
const err = (status: number, code: string) => json({ error: { code, message: `msg ${code}` } }, status);

const withReadiness = (r: Partial<OnboardingReadiness>): OnboardingReadiness => ({ ...READINESS, ...r });

beforeEach(() => {
  nav.repoId = "r1";
  repo.activeRepo = { id: "r1", full_name: "acme/payments-api" };
  calls = [];
  getStatus = 200;
  response = { tour: TOUR, readiness: READINESS };
  generate = () => json({ tour: TOUR, attempt: { outcome: "full", status_reasons: [] } });
  mm.parse.mockReset().mockResolvedValue(true);
  mm.render.mockReset().mockResolvedValue({ svg: "<svg></svg>" });
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ method, url });
      if (method === "POST" && url.endsWith("/onboarding/generate")) return generate();
      if (method === "POST" && url.endsWith("/resync")) return json({ status: "accepted" }, 202);
      return getStatus === 200 ? json(response) : err(getStatus, "boom");
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ onboarding }}>
        <OnboardingTourView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}
const posts = () => calls.filter((c) => c.method === "POST");

describe("OnboardingTourView states", () => {
  it("prompts to select a repository and makes no request", () => {
    nav.repoId = "_";
    repo.activeRepo = null;
    renderView();
    expect(screen.getByText("Select a repository")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("shows a loading state", () => {
    renderView();
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("shows the load error with a working retry", async () => {
    getStatus = 500;
    renderView();
    expect(await screen.findByText("Couldn’t load the onboarding tour")).toBeInTheDocument();
    getStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText(/Generated from index/)).toBeInTheDocument();
  });

  it("shows the not-cloned state with generate disabled", async () => {
    response = { tour: null, readiness: withReadiness({ cloned: false }) };
    renderView();
    expect(await screen.findByText("Repository not cloned yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Generate tour/ })).toBeDisabled();
  });

  it("shows the empty state naming the model and does not POST on mount", async () => {
    response = { tour: null, readiness: READINESS };
    renderView();
    const btn = await screen.findByRole("button", { name: "Generate tour (openai/gpt-test)" });
    expect(posts()).toHaveLength(0);
    fireEvent.click(btn);
    await waitFor(() => expect(posts()).toHaveLength(1));
  });

  it("sets the breadcrumb", async () => {
    renderView();
    await screen.findByText(/Generated from index/);
    expect(crumbs.value.map((c) => c.label)).toEqual(["acme/payments-api", "Onboarding Tour"]);
  });
});

describe("OnboardingTourView tour", () => {
  it("renders header, subtitle and the ON THIS PAGE list", async () => {
    renderView();
    expect(await screen.findByText("Onboarding for", { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/Generated from index of 12,450 files at idx1234 · generated 2h ago/)).toBeInTheDocument();
    expect(screen.getByText("ON THIS PAGE")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Critical paths" })[0]).toHaveAttribute("href", "#critical");
  });

  it("falls back to the commit sha in the subtitle when there was no index", async () => {
    response = { tour: { ...TOUR, index_sha: "" }, readiness: READINESS };
    renderView();
    expect(await screen.findByText(/at commit9 ·/)).toBeInTheDocument();
  });

  it("keeps the old tour visible with progress while regenerating, then shows the new one", async () => {
    let release!: () => void;
    const next: OnboardingTour = { ...TOUR, critical_paths: { items: [{ path: "src/new.ts", reason: "fresh" }], note: null } };
    generate = () =>
      new Promise((resolve) => {
        release = () => resolve(new Response(JSON.stringify({ tour: next, attempt: { outcome: "full", status_reasons: [] } }), { status: 200 }));
      });
    renderView();
    await screen.findByText(/App bootstrap/);
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByText(/current one stays visible/)).toBeInTheDocument();
    expect(screen.getByText(/App bootstrap/)).toBeInTheDocument();
    response = { tour: next, readiness: READINESS };
    await act(async () => release());
    expect(await screen.findByText(/fresh/)).toBeInTheDocument();
    expect(screen.queryByText(/current one stays visible/)).toBeNull();
  });

  it.each([
    [409, "generation_in_progress", /already in progress/],
    [409, "repo_not_ready", /not ready/],
    [429, "internal_error", /Too many generation requests/],
    [500, "internal_error", /could not generate the tour/],
  ])("shows an inline error for %s %s and keeps the tour", async (status, code, text) => {
    generate = () => err(status, code);
    renderView();
    await screen.findByText(/App bootstrap/);
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    expect(screen.getByText(/App bootstrap/)).toBeInTheDocument();
  });

  it("shows a network error inline", async () => {
    renderView();
    await screen.findByText(/App bootstrap/);
    generate = () => Promise.reject(new TypeError("down"));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not reach/);
  });
});

describe("OnboardingTourView banners", () => {
  it("skeleton banner lists reasons and offers Resync for an index reason", async () => {
    response = { tour: { ...TOUR, mode: "skeleton", model: null, status_reasons: ["flag_off", "index_partial"] }, readiness: READINESS };
    renderView();
    expect(await screen.findByText(/skeleton, built without the model or index/)).toBeInTheDocument();
    expect(screen.getByText("Repository indexing is turned off.")).toBeInTheDocument();
    expect(screen.getByText("The repository index is only partial.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Resync repository" }));
    await waitFor(() => expect(posts().some((c) => c.url.endsWith("/repos/r1/resync"))).toBe(true));
  });

  it("flag_off alone shows the reason text only, no Resync", async () => {
    response = { tour: { ...TOUR, mode: "skeleton", model: null, status_reasons: ["flag_off"] }, readiness: READINESS };
    renderView();
    expect(await screen.findByText("Repository indexing is turned off.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resync repository" })).toBeNull();
  });

  it("shows the fallback notice when a regeneration fell back to a skeleton", async () => {
    generate = () => json({ tour: TOUR, attempt: { outcome: "skeleton", status_reasons: ["llm_failed"] } });
    renderView();
    await screen.findByText(/App bootstrap/);
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByText(/regeneration fell back to a skeleton/)).toBeInTheDocument();
    expect(screen.getByText("The model call failed or timed out.")).toBeInTheDocument();
    expect(screen.getByText(/previous tour from 2h ago is shown/)).toBeInTheDocument();
  });

  it("shows the stale banner with both short shas and a Regenerate action", async () => {
    response = { tour: TOUR, readiness: withReadiness({ stale: true, index_sha: "newsha99999" }) };
    renderView();
    expect(await screen.findByText(/Index has moved since this tour was generated \(idx1234 → newsha9\)/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Regenerate" })).toHaveLength(2);
  });
});

describe("OnboardingTourView navigation", () => {
  it("highlights the section reported by the IntersectionObserver", async () => {
    let cb!: IntersectionObserverCallback;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(c: IntersectionObserverCallback) {
          cb = c;
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    renderView();
    await screen.findByText(/App bootstrap/);
    const link = screen.getAllByRole("link", { name: "How to run locally" })[0]!;
    expect(link).not.toHaveAttribute("aria-current");
    act(() => cb([{ target: document.getElementById("run")!, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(link).toHaveAttribute("aria-current", "true");
  });
  it("marks a clicked section active even when the observer never reports it (short last sections)", async () => {
    let cb!: IntersectionObserverCallback;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(c: IntersectionObserverCallback) {
          cb = c;
        }
        observe() {}
        disconnect() {}
        unobserve() {}
      },
    );
    renderView();
    await screen.findByText(/App bootstrap/);
    const tasks = screen.getAllByRole("link", { name: "First tasks" })[0]!;
    const reading = screen.getAllByRole("link", { name: "Guided reading path" })[0]!;
    fireEvent.click(reading);
    expect(reading).toHaveAttribute("aria-current", "true");
    // the observer still reports an earlier section while the scroll settles: the click wins
    act(() => cb([{ target: document.getElementById("run")!, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver));
    expect(reading).toHaveAttribute("aria-current", "true");
    fireEvent.click(tasks);
    expect(tasks).toHaveAttribute("aria-current", "true");
    expect(reading).not.toHaveAttribute("aria-current");
  });
});
