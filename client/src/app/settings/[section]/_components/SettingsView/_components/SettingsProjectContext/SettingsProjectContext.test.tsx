import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import messages from "../../../../../../../../messages/en/settings.json";
import { SettingsProjectContext } from "./SettingsProjectContext";

let stored: Record<string, unknown>;
let putStatus: number;
const puts: unknown[] = [];

const resp = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

beforeEach(() => {
  stored = { theme: "dark" };
  putStatus = 200;
  puts.length = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const body = JSON.parse(String(init.body));
        puts.push(body);
        if (putStatus === 422) return resp({ error: { code: "validation_error", message: "Glob must end with .md" } }, 422);
        stored = { ...stored, ...body };
        return resp(stored);
      }
      return resp(stored);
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
      <NextIntlClientProvider locale="en" messages={{ settings: messages }}>
        <SettingsProjectContext />
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("SettingsProjectContext", () => {
  it("shows the defaults when the settings lack the keys, each next to its field", async () => {
    renderView();
    expect(await screen.findByDisplayValue("**/{specs,docs,insights}/**/*.md")).toBeInTheDocument();
    expect(screen.getByLabelText("Per-document token cap")).toHaveValue(4000);
    expect(screen.getByLabelText("Per-run token cap")).toHaveValue(12000);
    expect(screen.getByText(/Default: 4000/)).toBeInTheDocument();
    expect(screen.getByText(/Default: 12000/)).toBeInTheDocument();
    expect(screen.getByText(/Default: \*\*\/\{specs,docs,insights\}\/\*\*\/\*\.md/)).toBeInTheDocument();
  });

  it("save sends all three keys in one PUT", async () => {
    renderView();
    const doc = await screen.findByLabelText("Per-document token cap");
    fireEvent.change(doc, { target: { value: "600" } });
    fireEvent.change(screen.getByLabelText("Per-run token cap"), { target: { value: "2000" } });
    fireEvent.click(screen.getByRole("button", { name: "Add glob" }));
    fireEvent.change(screen.getByLabelText("Search glob 2"), { target: { value: "notes/**/*.md" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      context_docs_globs: ["**/{specs,docs,insights}/**/*.md", "notes/**/*.md"],
      context_docs_max_doc_tokens: 600,
      context_docs_max_run_tokens: 2000,
    });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("'Reset to defaults' PUTs the three defaults and restores the fields", async () => {
    stored = { context_docs_globs: ["x/*.md"], context_docs_max_doc_tokens: 700, context_docs_max_run_tokens: 900 + 1100 };
    renderView();
    expect(await screen.findByDisplayValue("x/*.md")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      context_docs_globs: ["**/{specs,docs,insights}/**/*.md"],
      context_docs_max_doc_tokens: 4000,
      context_docs_max_run_tokens: 12000,
    });
    expect(await screen.findByDisplayValue("**/{specs,docs,insights}/**/*.md")).toBeInTheDocument();
    expect(screen.getByLabelText("Per-document token cap")).toHaveValue(4000);
  });

  it("blocks an invalid glob locally with an inline message and sends nothing", async () => {
    renderView();
    const glob = await screen.findByLabelText("Search glob 1");
    fireEvent.change(glob, { target: { value: "../x.txt" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Glob must end with .md")).toBeInTheDocument();
    expect(puts).toHaveLength(0);
  });

  it("rejects a per-document cap above the per-run cap", async () => {
    renderView();
    fireEvent.change(await screen.findByLabelText("Per-document token cap"), { target: { value: "5000" } });
    fireEvent.change(screen.getByLabelText("Per-run token cap"), { target: { value: "2000" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Per-document cap must not exceed the per-run cap")).toBeInTheDocument();
    expect(puts).toHaveLength(0);
  });

  it("shows the server's 422 message and keeps the form values", async () => {
    putStatus = 422;
    renderView();
    const doc = await screen.findByLabelText("Per-document token cap");
    fireEvent.change(doc, { target: { value: "800" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Glob must end with .md")).toBeInTheDocument();
    expect(screen.getByLabelText("Per-document token cap")).toHaveValue(800);
  });
});
