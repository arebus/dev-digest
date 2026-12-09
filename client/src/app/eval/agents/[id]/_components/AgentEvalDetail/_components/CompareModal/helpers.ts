/* helpers.ts — pure helpers of the compare modal: a line diff (LCS) and the config rows. */
import type { EvalRunSummary } from "@devdigest/shared";

export type DiffLine = { type: "same" | "add" | "del"; text: string };

/** Line-level diff of two texts via longest common subsequence. Plain text only. */
export function lineDiff(oldText: string, newText: string): DiffLine[] {
  const a = oldText === "" ? [] : oldText.split("\n");
  const b = newText === "" ? [] : newText.split("\n");
  const lcs: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: "same", text: a[i]! });
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) {
      out.push({ type: "del", text: a[i++]! });
    } else {
      out.push({ type: "add", text: b[j++]! });
    }
  }
  while (i < a.length) out.push({ type: "del", text: a[i++]! });
  while (j < b.length) out.push({ type: "add", text: b[j++]! });
  return out;
}

export interface ConfigRow {
  key: "model" | "agentVersion" | "strategy" | "datasetVersion" | "trials" | "skills";
  a: string;
  b: string;
  changed: boolean;
}

const skillsText = (r: Pick<EvalRunSummary, "skills">) =>
  r.skills.map((s) => `${s.name} v${s.version}`).join(", ") || "—";

/** Side-by-side configuration of two runs; `changed` marks differing values. */
export function configRows(a: EvalRunSummary, b: EvalRunSummary): ConfigRow[] {
  const rows: Omit<ConfigRow, "changed">[] = [
    { key: "model", a: `${a.provider}/${a.model}`, b: `${b.provider}/${b.model}` },
    { key: "agentVersion", a: `v${a.agent_version}`, b: `v${b.agent_version}` },
    { key: "strategy", a: a.strategy, b: b.strategy },
    { key: "datasetVersion", a: `#${a.dataset_version}`, b: `#${b.dataset_version}` },
    { key: "trials", a: String(a.trials), b: String(b.trials) },
    { key: "skills", a: skillsText(a), b: skillsText(b) },
  ];
  return rows.map((r) => ({ ...r, changed: r.a !== r.b }));
}
