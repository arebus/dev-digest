import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Agent, AgentContextDocs, ContextDoc, ContextDocList } from "@devdigest/shared";
import context from "../../../../../../../../messages/en/context.json";

const repo = vi.hoisted(() => ({ value: { repoId: "r1" as string | null, activeRepo: { id: "r1" } as unknown } }));
vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => repo.value }));

import { ContextTab } from "./ContextTab";

const doc = (path: string, tokens: number, category: ContextDoc["category"] = "docs"): ContextDoc => ({
  path,
  folder: path.slice(0, path.lastIndexOf("/") + 1),
  category,
  size_bytes: tokens * 4,
  tokens,
  used_by_agents: 1,
});
const LIST: ContextDocList = {
  repo_id: "r1",
  clone_sha: "abc",
  synced_at: null,
  globs: ["**/docs/**/*.md"],
  max_doc_tokens: 4000,
  max_run_tokens: 12000,
  truncated: false,
  total_tokens: 600,
  docs: [doc("docs/a.md", 100), doc("docs/b.md", 200), doc("specs/c.md", 300, "specs")],
};
const AGENT = { id: "ag1", name: "Sec", strategy: "single-pass" } as Agent;

let attached: AgentContextDocs;
let list: ContextDocList;
let listStatus = 200;
let putResolve: ((v: Response) => void) | null;
const puts: { url: string; body: unknown }[] = [];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(status === 200 ? body : { error: { code: "repo_not_ready", message: "not ready" } }), {
    status,
    headers: { "content-type": "application/json" },
  });

beforeEach(() => {
  repo.value = { repoId: "r1", activeRepo: { id: "r1" } };
  list = LIST;
  listStatus = 200;
  puts.length = 0;
  putResolve = null;
  attached = { agent_id: "ag1", repo_id: "r1", paths: ["docs/b.md"], inherited: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        puts.push({ url, body: JSON.parse(String(init.body)) });
        return new Promise<Response>((res) => (putResolve = res));
      }
      if (url.includes("/context-docs/content")) return Promise.resolve(json({ path: "docs/a.md", content: "# Hello\n\n<script>alert(1)</script>", tokens: 5 }));
      if (url.includes("/agents/")) return Promise.resolve(json(attached));
      return Promise.resolve(json(list, listStatus));
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderTab(agent: Agent = AGENT) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ context }}>
        <ContextTab agent={agent} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("agent ContextTab", () => {
  it("shows the badge, the order hint, per-row tokens, and the total", async () => {
    renderTab();
    expect(await screen.findByText("1 of 3 attached")).toBeInTheDocument();
    expect(screen.getByText(/earlier documents appear earlier/)).toBeInTheDocument();
    expect(screen.getAllByText("≈ 200 tokens")).toHaveLength(2); // row + total
    expect(screen.getByText("≈ 100 tokens")).toBeInTheDocument();
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((b) => b.getAttribute("aria-checked"))).toEqual(["true", "false", "false"]);
  });

  it("ticking PUTs the full ordered list and updates the total before the save completes", async () => {
    renderTab();
    fireEvent.click(await screen.findByRole("checkbox", { name: "c.md" }));
    // total updates immediately (optimistic), while the PUT is still pending
    expect(await screen.findByText("≈ 500 tokens")).toBeInTheDocument();
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.url).toContain("/agents/ag1/context-docs?repoId=r1");
    expect(puts[0]!.body).toEqual({ paths: ["docs/b.md", "specs/c.md"] });
  });

  it("reorders by drag and drop with the full list", async () => {
    attached = { ...attached, paths: ["docs/b.md", "specs/c.md"] };
    renderTab();
    await screen.findByText("2 of 3 attached");
    fireEvent.dragStart(screen.getByTestId("doc-row-specs/c.md"));
    fireEvent.dragOver(screen.getByTestId("doc-row-docs/b.md"));
    fireEvent.drop(screen.getByTestId("doc-row-docs/b.md"));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.body).toEqual({ paths: ["specs/c.md", "docs/b.md"] });
  });

  it("shows a 'Not found in repo' badge with 0 tokens and a Detach action", async () => {
    attached = { ...attached, paths: ["docs/b.md", "gone/x.md"] };
    renderTab();
    expect(await screen.findByText("Not found in repo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Detach x.md" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.body).toEqual({ paths: ["docs/b.md"] });
    // missing path adds nothing to the total
    expect(screen.getAllByText("≈ 200 tokens").length).toBeGreaterThan(0);
  });

  it("lists inherited skill documents read-only with the skill name, deduped in the total", async () => {
    attached = {
      ...attached,
      inherited: [{ skill_id: "s1", skill_name: "rubric", paths: ["docs/b.md", "specs/c.md"] }],
    };
    renderTab();
    expect(await screen.findByText("Inherited from skills")).toBeInTheDocument();
    expect(screen.getAllByText("skill rubric")).toHaveLength(2);
    // own b (200) + inherited b (dup) + c (300) = 500
    expect(screen.getByText("≈ 500 tokens")).toBeInTheDocument();
    // inherited rows have no checkbox: only the 3 own rows do
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
  });

  it("notes that map-reduce and auto send the documents with every chunk", async () => {
    renderTab({ ...AGENT, strategy: "map-reduce" } as Agent);
    expect(await screen.findByText(/sent with every chunk/)).toBeInTheDocument();
  });

  it("has no chunk note for single-pass", async () => {
    renderTab();
    await screen.findByText("1 of 3 attached");
    expect(screen.queryByText(/sent with every chunk/)).not.toBeInTheDocument();
  });

  it("warns against the caps returned with the list", async () => {
    list = { ...LIST, max_doc_tokens: 250, max_run_tokens: 400 };
    attached = { ...attached, paths: ["docs/a.md", "docs/b.md", "specs/c.md"] };
    renderTab();
    expect(await screen.findByTestId("cap-warning-doc")).toHaveTextContent("per-document cap of 250");
    expect(screen.getByTestId("cap-warning-run")).toHaveTextContent("per-run cap of 400");
    expect(screen.getByTestId("cap-warning-run")).toHaveTextContent("from position 3");
  });

  it("opens a read-only preview of a document", async () => {
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: "Preview a.md" }));
    expect(await screen.findByText("Hello")).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
  });

  it("shows a prompt when no repository is active", () => {
    repo.value = { repoId: null, activeRepo: null };
    renderTab();
    expect(screen.getByText(/Select a repository to attach/)).toBeInTheDocument();
  });

  it("shows the not-cloned state on 409", async () => {
    listStatus = 409;
    renderTab();
    expect(await screen.findByText(/not cloned yet/)).toBeInTheDocument();
  });
});
