import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ContextDoc, ContextDocList, SkillContextDocs, SkillListItem } from "@devdigest/shared";
import context from "../../../../../../../../../messages/en/context.json";

vi.mock("@/lib/repo-context", () => ({ useActiveRepo: () => ({ repoId: "r1", activeRepo: { id: "r1" } }) }));

import { ContextTab } from "./ContextTab";

const doc = (path: string, tokens: number): ContextDoc => ({
  path,
  folder: path.slice(0, path.lastIndexOf("/") + 1),
  category: "specs",
  size_bytes: 1,
  tokens,
  used_by_agents: 0,
});
const LIST: ContextDocList = {
  repo_id: "r1",
  clone_sha: "abc",
  synced_at: null,
  globs: [],
  max_doc_tokens: 4000,
  max_run_tokens: 12000,
  truncated: false,
  total_tokens: 30,
  docs: [doc("specs/a.md", 10), doc("specs/b.md", 20)],
};
const SKILL = { id: "sk1", name: "rubric" } as SkillListItem;
let attached: SkillContextDocs;
const puts: { url: string; body: unknown }[] = [];

const ok = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }));

beforeEach(() => {
  puts.length = 0;
  attached = { skill_id: "sk1", repo_id: "r1", paths: ["specs/b.md"] };
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        puts.push({ url, body });
        attached = { ...attached, paths: body.paths };
        return ok(attached);
      }
      if (url.includes("/skills/")) return ok(attached);
      return ok(LIST);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderTab() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <NextIntlClientProvider locale="en" messages={{ context }}>
        <ContextTab skill={SKILL} />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("skill ContextTab", () => {
  it("shows the attached badge, the inherit hint and the Serializes-as box", async () => {
    renderTab();
    expect(await screen.findByText("1 attached")).toBeInTheDocument();
    expect(screen.getByText("Any agent using this skill inherits these documents.")).toBeInTheDocument();
    expect(screen.getByTestId("serializes-as").textContent).toBe("## Project context\n- specs/b.md");
  });

  it("ticking PUTs /skills/:id/context-docs?repoId= and the box lists paths in order", async () => {
    renderTab();
    fireEvent.click(await screen.findByRole("checkbox", { name: "a.md" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]!.url).toContain("/skills/sk1/context-docs?repoId=r1");
    expect(puts[0]!.body).toEqual({ paths: ["specs/b.md", "specs/a.md"] });
    await waitFor(() =>
      expect(screen.getByTestId("serializes-as").textContent).toBe("## Project context\n- specs/b.md\n- specs/a.md"),
    );
    expect(screen.getByText("≈ 30 tokens")).toBeInTheDocument();
  });
});
