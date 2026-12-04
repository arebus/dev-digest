import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor, within, act } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContextDoc, ContextDocList } from "@devdigest/shared";
import context from "../../../../../../../messages/en/context.json";

const nav = vi.hoisted(() => ({ repoId: "r1" }));
const repo = vi.hoisted(() => ({ activeRepo: { id: "r1", full_name: "acme/payments-api" } as unknown }));
const crumbs = vi.hoisted(() => ({ value: [] as { label: string }[] }));

vi.mock("next/navigation", () => ({ useParams: () => ({ repoId: nav.repoId }) }));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: nav.repoId, activeRepo: repo.activeRepo }) }));
vi.mock("@/components/app-shell", () => ({
  AppShell: ({ crumb, children }: { crumb: { label: string }[]; children: React.ReactNode }) => {
    crumbs.value = crumb;
    return <div>{children}</div>;
  },
}));

import { ProjectContextView } from "./ProjectContextView";

const doc = (path: string, category: ContextDoc["category"], tokens = 10, used = 2): ContextDoc => ({
  path,
  folder: path.slice(0, path.lastIndexOf("/") + 1),
  category,
  size_bytes: tokens * 4,
  tokens,
  used_by_agents: used,
});
const LONG = "packages/server/src/modules/reviews/docs/architecture/overview-of-everything.md";
const LIST: ContextDocList = {
  repo_id: "r1",
  clone_sha: "sha1",
  synced_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  globs: ["**/{specs,docs,insights}/**/*.md"],
  max_doc_tokens: 4000,
  max_run_tokens: 12000,
  truncated: false,
  total_tokens: 1240,
  docs: [doc("specs/public-api.md", "specs", 100, 3), doc("docs/readme.md", "docs"), doc(LONG, "docs"), doc("insights/x.md", "insights")],
};

let list: ContextDocList;
let listStatus: number;
let content: string;
let calls: { method: string; url: string }[];

const resp = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(status === 200 ? body : { error: { code: "repo_not_ready", message: "not ready" } }), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );

beforeEach(() => {
  nav.repoId = "r1";
  repo.activeRepo = { id: "r1", full_name: "acme/payments-api" };
  list = LIST;
  listStatus = 200;
  content = "# Public API\n\nBody text";
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      calls.push({ method: init?.method ?? "GET", url });
      if (init?.method === "POST") return resp({ status: "accepted" });
      if (url.includes("/content")) return resp({ path: "p", content, tokens: 1 });
      return resp(list, listStatus);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function renderView() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ context }}>
        <ProjectContextView />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("ProjectContextView", () => {
  it("groups documents by category and sets the breadcrumb", async () => {
    renderView();
    expect((await screen.findAllByText("public-api.md")).length).toBeGreaterThan(0);
    expect(screen.getByText("specs · 1")).toBeInTheDocument();
    expect(screen.getByText("docs · 2")).toBeInTheDocument();
    expect(screen.getByText("insights · 1")).toBeInTheDocument();
    expect(crumbs.value.map((c) => c.label)).toEqual(["acme/payments-api", "Project Context"]);
  });

  it("filters by name or path", async () => {
    renderView();
    await screen.findByText("specs · 1");
    fireEvent.change(screen.getByPlaceholderText("Filter by name or path…"), { target: { value: "readme" } });
    expect(screen.getByText("docs · 1")).toBeInTheDocument();
    expect(screen.queryByText("specs · 1")).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Filter by name or path…"), { target: { value: "zzz" } });
    expect(screen.getByText("No document matches the filter.")).toBeInTheDocument();
  });

  it("shortens long paths and keeps the full path in the tooltip", async () => {
    renderView();
    await screen.findByText("specs · 1");
    const row = screen.getByTitle(LONG);
    const shown = within(row).getByText(/…/);
    expect(shown.textContent!.length).toBeLessThan(LONG.length);
    expect(shown.textContent).toContain("overview-of-everything.md");
  });

  it("previews the selected document with its tokens and 'Used by N agents'", async () => {
    renderView();
    await screen.findByText("specs · 1");
    expect(await screen.findByText("Public API")).toBeInTheDocument();
    expect(screen.getByText("≈ 100 tokens")).toBeInTheDocument();
    expect(screen.getByText("Used by 3 agents")).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("docs/readme.md"));
    expect(screen.getByText("Used by 2 agents")).toBeInTheDocument();
  });

  it("does not execute scripts or load remote images from document markdown", async () => {
    content = "# T\n\n<script>window.__x=1</script>\n\n![logo](https://evil.example/x.png)\n\n<img src=\"http://evil.example/y.png\">";
    renderView();
    await screen.findByText("T");
    expect(document.querySelector("script")).toBeNull();
    expect(document.querySelector("img")).toBeNull();
    expect((window as unknown as { __x?: number }).__x).toBeUndefined();
  });

  it("renders the footer 'Indexed: N files · T tokens total · last X ago'", async () => {
    renderView();
    expect(await screen.findByText("Indexed: 4 files · ≈ 1,240 tokens total · last 5m ago")).toBeInTheDocument();
  });

  it("refresh resyncs the clone, then reloads the list until clone_sha changes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderView();
    await screen.findByText("specs · 1");
    list = { ...LIST, clone_sha: "sha2", total_tokens: 2000 };
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/repos/r1/resync"))).toBe(true));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(await screen.findByText(/≈ 2,000 tokens total/)).toBeInTheDocument();
  });

  it("has no edit, create, folder or upload controls", async () => {
    renderView();
    await screen.findByText("specs · 1");
    expect(screen.queryByRole("button", { name: /edit|new file|new folder|upload|create|re-index/i })).toBeNull();
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.querySelector('input[type="file"]')).toBeNull();
  });

  it("asks for a repository when none is active", () => {
    nav.repoId = "_";
    repo.activeRepo = null;
    renderView();
    expect(screen.getByText("Select a repository")).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });

  it("shows a loading skeleton while the list loads", () => {
    renderView();
    expect(screen.queryByText("specs · 1")).not.toBeInTheDocument();
    expect(screen.queryByText("Couldn’t load project documents")).not.toBeInTheDocument();
  });

  it("shows an error with a retry action", async () => {
    listStatus = 500;
    renderView();
    expect(await screen.findByText("Couldn’t load project documents")).toBeInTheDocument();
    listStatus = 200;
    fireEvent.click(screen.getByRole("button", { name: /retry/i }));
    expect(await screen.findByText("specs · 1")).toBeInTheDocument();
  });

  it("shows 'repository not cloned yet' on 409", async () => {
    listStatus = 409;
    renderView();
    expect(await screen.findByText("Repository not cloned yet")).toBeInTheDocument();
  });

  it("names the active search globs when no document matches", async () => {
    list = { ...LIST, docs: [], total_tokens: 0, globs: ["a/**/*.md", "b/*.md"] };
    renderView();
    expect(await screen.findByText("No documents found")).toBeInTheDocument();
    expect(screen.getByText(/a\/\*\*\/\*\.md\s+b\/\*\.md/)).toBeInTheDocument();
  });

  it("says so above the list when the list is truncated at 500", async () => {
    list = { ...LIST, truncated: true };
    renderView();
    expect(await screen.findByText("Showing the first 4 documents; more matched your globs.")).toBeInTheDocument();
  });
});
