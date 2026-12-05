/* PathText — a file path shortened in the middle, full path in the tooltip. */
import { shortenPath } from "@/lib/context-docs";
import { PATH_MAX_CHARS } from "../../constants";

export function PathText({ path }: { path: string }) {
  return (
    <span className="mono" title={path} style={{ fontSize: 12.5, wordBreak: "break-all" }}>
      {shortenPath(path, PATH_MAX_CHARS)}
    </span>
  );
}
