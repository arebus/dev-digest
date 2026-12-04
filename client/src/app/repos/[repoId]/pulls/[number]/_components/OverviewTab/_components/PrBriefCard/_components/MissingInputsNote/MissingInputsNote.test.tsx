import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import brief from "../../../../../../../../../../../../messages/en/brief.json";
import { MissingInputsNote } from "./MissingInputsNote";

afterEach(cleanup);
const wrap = (ui: React.ReactNode) =>
  render(<NextIntlClientProvider locale="en" messages={{ brief }}>{ui}</NextIntlClientProvider>);

describe("MissingInputsNote", () => {
  it("renders nothing when nothing is missing", () => {
    const { container } = wrap(<MissingInputsNote items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("lists inputs with status and optional reason", () => {
    wrap(
      <MissingInputsNote
        items={[
          { input: "clone", status: "missing", reason: null },
          { input: "blast", status: "degraded", reason: "no_data" },
        ]}
      />,
    );
    expect(screen.getByText("Local clone (missing)")).toBeInTheDocument();
    expect(screen.getByText("Blast radius (partial): no_data")).toBeInTheDocument();
  });
});
