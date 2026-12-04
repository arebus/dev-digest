import { describe, it, expect } from "vitest";
import { findRenderedNewLine, parsePatch } from "./helpers";

describe("findRenderedNewLine", () => {
  const lines = parsePatch("@@ -1,2 +1,3 @@\n ctx\n-old\n+new\n+newer");
  it("finds context and added lines by new-side number", () => {
    expect(lines[findRenderedNewLine(lines, 2)]?.text).toBe("new");
    expect(lines[findRenderedNewLine(lines, 1)]?.text).toBe("ctx");
  });
  it("returns -1 when the line is not rendered", () => {
    expect(findRenderedNewLine(lines, 40)).toBe(-1);
  });
});
