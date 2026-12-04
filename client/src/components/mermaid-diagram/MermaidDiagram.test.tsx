import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";

const m = vi.hoisted(() => ({
  initialize: vi.fn(),
  parse: vi.fn(),
  render: vi.fn(),
}));
vi.mock("mermaid", () => ({ default: m }));

import { MermaidDiagram } from "./MermaidDiagram";

const SVG = '<svg><g class="node"><text>src/a.ts</text></g></svg>';

beforeEach(() => {
  m.initialize.mockReset();
  m.parse.mockReset().mockResolvedValue(true);
  m.render.mockReset().mockResolvedValue({ svg: SVG });
});
afterEach(cleanup);

describe("MermaidDiagram", () => {
  it("initializes mermaid with strict security and no HTML labels", async () => {
    render(<MermaidDiagram chart="flowchart TD; A-->B" />);
    await waitFor(() => expect(m.render).toHaveBeenCalled());
    expect(m.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ securityLevel: "strict", htmlLabels: false, flowchart: { htmlLabels: false } }),
    );
  });

  it("shows the fallback when parse says invalid", async () => {
    m.parse.mockResolvedValue(false);
    render(<MermaidDiagram chart="flowchart TD; A-->" fallback={<p>fallback here</p>} />);
    expect(await screen.findByText("fallback here")).toBeInTheDocument();
  });

  it("shows the fallback when render throws", async () => {
    m.render.mockRejectedValue(new Error("boom"));
    render(<MermaidDiagram chart="flowchart TD; A-->B" fallback={<p>fallback here</p>} />);
    expect(await screen.findByText("fallback here")).toBeInTheDocument();
  });

  it("renders nothing without a fallback", async () => {
    m.parse.mockResolvedValue(false);
    const { container } = render(<MermaidDiagram chart="flowchart TD; A-->" />);
    await waitFor(() => expect(m.parse).toHaveBeenCalled());
    await waitFor(() => expect(container.firstChild).toBeNull());
  });

  it("reports the label of a clicked node", async () => {
    const onNodeClick = vi.fn();
    const { container } = render(<MermaidDiagram chart="flowchart TD; A-->B" onNodeClick={onNodeClick} />);
    await waitFor(() => expect(container.querySelector("g.node")).not.toBeNull());
    // the delegated listener is attached in the commit after the SVG appears: retry the click
    await waitFor(() => {
      fireEvent.click(container.querySelector("g.node text")!);
      expect(onNodeClick).toHaveBeenCalledWith("src/a.ts");
    });
  });
});
