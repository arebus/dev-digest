#!/usr/bin/env node
// Collects workflow metrics (tokens, agent order, timing, optional deep analysis)
// from Claude Code transcripts. Read-only: writes nothing, sends nothing.
// The transcript format is internal to Claude Code and may change: every field is
// read defensively, and when usage data is missing we say so instead of printing zeros.
//
// Usage: node collect.mjs [--session <id|prefix|latest>] [--workflow <cmd>] [--since <ISO>]
//                         [--deep] [--json] [--dir <projects dir>]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

// ---------- args ----------
const args = { session: 'latest', deep: false, json: false };
{
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    const k = a[i];
    if (k === '--deep') args.deep = true;
    else if (k === '--json') args.json = true;
    else if (['--session', '--workflow', '--since', '--dir'].includes(k)) args[k.slice(2)] = a[++i];
    else die(`unknown argument: ${k}`);
  }
}

function die(msg) {
  console.error(`collect.mjs: ${msg}`);
  process.exit(2);
}

// ---------- helpers ----------
const REDACT = /(sk-[A-Za-z0-9_-]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]+|AKIA[0-9A-Z]{16})/g;
const clip = (s, n = 140) => String(s ?? '').replace(REDACT, '[redacted]').replace(/\s+/g, ' ').trim().slice(0, n);
const fmt = (n) => (n == null ? 'n/a' : n >= 10000 ? `${(n / 1000).toFixed(1)}k` : String(n));
const secs = (ms) => (ms == null ? 'n/a' : ms >= 60000 ? `${(ms / 60000).toFixed(1)}m` : `${(ms / 1000).toFixed(0)}s`);
const ms = (iso) => (iso ? Date.parse(iso) : NaN);

function readJsonl(file) {
  const recs = [];
  let bad = 0;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      recs.push(JSON.parse(line));
    } catch {
      bad++;
    }
  }
  return { recs, bad };
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === 'string' ? c : c?.text ?? '')).join('\n');
  return '';
}

// Streaming writes one record per content block with the same message.id;
// the record with the largest output_tokens carries the final usage.
function dedupeUsage(recs) {
  const m = new Map();
  for (const r of recs) {
    if (r?.type !== 'assistant') continue;
    const msg = r.message;
    if (!msg?.usage || !msg.id || msg.model === '<synthetic>') continue;
    const out = msg.usage.output_tokens ?? 0;
    const prev = m.get(msg.id);
    if (!prev || out >= prev.out) m.set(msg.id, { u: msg.usage, model: msg.model ?? 'unknown', ts: r.timestamp, out });
  }
  return [...m.values()];
}

function tally(entries) {
  const t = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, thinking: 0, turns: entries.length, peak: 0 };
  for (const { u } of entries) {
    t.input += u.input_tokens ?? 0;
    t.cacheWrite += u.cache_creation_input_tokens ?? 0;
    t.cacheRead += u.cache_read_input_tokens ?? 0;
    t.output += u.output_tokens ?? 0;
    t.thinking += u.output_tokens_details?.thinking_tokens ?? 0;
    t.peak = Math.max(t.peak, (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0));
  }
  const denom = t.input + t.cacheRead + t.cacheWrite;
  t.cacheHit = denom ? t.cacheRead / denom : null;
  return t;
}

function byModel(entries) {
  const groups = new Map();
  for (const e of entries) {
    if (!groups.has(e.model)) groups.set(e.model, []);
    groups.get(e.model).push(e);
  }
  return Object.fromEntries([...groups].map(([model, es]) => [model, tally(es)]));
}

// ---------- locate the session ----------
const projectsRoot = args.dir ?? path.join(os.homedir(), '.claude', 'projects');
const slug = process.cwd().replace(/[^A-Za-z0-9]/g, '-');
const projectDir = path.join(projectsRoot, slug);
if (!fs.existsSync(projectDir)) die(`no transcripts at ${projectDir} (run from the repo root, or pass --dir)`);

const sessions = fs
  .readdirSync(projectDir)
  .filter((f) => f.endsWith('.jsonl'))
  .map((f) => ({ id: f.slice(0, -6), mtime: fs.statSync(path.join(projectDir, f)).mtimeMs }))
  .sort((a, b) => b.mtime - a.mtime);
if (!sessions.length) die(`no .jsonl sessions in ${projectDir}`);

const session = args.session === 'latest' ? sessions[0] : sessions.find((s) => s.id.startsWith(args.session));
if (!session) die(`session not found: ${args.session}`);

const main = readJsonl(path.join(projectDir, `${session.id}.jsonl`));
const subDir = path.join(projectDir, session.id, 'subagents');

// ---------- boundary ----------
let boundary = args.since ?? null;
let boundaryNote = boundary ? `since ${boundary}` : 'whole session';
if (args.workflow) {
  const needle = `<command-name>/${args.workflow.replace(/^\//, '')}</command-name>`;
  let found = null;
  for (const r of main.recs) {
    if (r?.type === 'user' && r.timestamp && JSON.stringify(r.message ?? '').includes(needle)) found = r.timestamp;
  }
  if (found) {
    boundary = found;
    boundaryNote = `from last /${args.workflow} at ${found}`;
  } else {
    boundaryNote = `/${args.workflow} not found in this session: using whole session`;
  }
}
const inRange = (ts) => !boundary || (ts && ts >= boundary);

// ---------- main-session metrics ----------
const mainUsage = dedupeUsage(main.recs).filter((e) => inRange(e.ts));
const mainAvailable = mainUsage.length > 0;
const costState = [...main.recs].reverse().find((r) => r?.type === 'cost-state');

// ---------- agent calls ----------
const calls = [];
const waveOf = new Map();
const sendMsgTo = new Map();
for (const r of main.recs) {
  if (r?.type !== 'assistant' || !inRange(r.timestamp)) continue;
  for (const c of r.message?.content ?? []) {
    if (c?.type !== 'tool_use') continue;
    if (c.name === 'Agent' || c.name === 'Task') {
      const mid = r.message.id ?? r.uuid;
      if (!waveOf.has(mid)) waveOf.set(mid, waveOf.size + 1);
      calls.push({
        toolUseId: c.id,
        type: c.input?.subagent_type ?? 'general-purpose',
        description: c.input?.description ?? '',
        promptBytes: Buffer.byteLength(String(c.input?.prompt ?? '')),
        background: !!c.input?.run_in_background,
        wave: waveOf.get(mid),
        mid,
        ts: r.timestamp,
      });
    } else if (c.name === 'SendMessage') {
      const to = String(c.input?.to ?? '');
      sendMsgTo.set(to, (sendMsgTo.get(to) ?? 0) + 1);
    }
  }
}
const waveSize = new Map();
for (const c of calls) waveSize.set(c.mid, (waveSize.get(c.mid) ?? 0) + 1);

// toolUseId -> agentId, from tool results and from meta files
const agentByToolUse = new Map();
for (const r of main.recs) {
  const id = r?.toolUseResult?.agentId;
  if (r?.type === 'user' && id) {
    for (const c of r.message?.content ?? []) if (c?.type === 'tool_result' && c.tool_use_id) agentByToolUse.set(c.tool_use_id, id);
  }
}
const metaByAgent = new Map();
if (fs.existsSync(subDir)) {
  for (const f of fs.readdirSync(subDir)) {
    const m = f.match(/^agent-(.+)\.meta\.json$/);
    if (!m) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(subDir, f), 'utf8'));
      metaByAgent.set(m[1], meta);
      if (meta.toolUseId && !agentByToolUse.has(meta.toolUseId)) agentByToolUse.set(meta.toolUseId, m[1]);
    } catch {
      /* ignore broken meta */
    }
  }
}

const STATUS = /\b(DONE|PARTIAL|BLOCKED|FAILED|PASS|FINDINGS|COMPLETE|INCOMPLETE|UNVERIFIED|NEEDS CLARIFICATION|NONE)\b/;
const readsByFile = new Map();

const agents = calls.map((call, i) => {
  const agentId = agentByToolUse.get(call.toolUseId) ?? null;
  const row = { n: i + 1, ...call, agentId, parallel: waveSize.get(call.mid), notes: [] };
  row.model = (agentId && metaByAgent.get(agentId)?.model) || null;
  row.sendMessages = agentId ? sendMsgTo.get(agentId) ?? 0 : 0;
  const file = agentId && path.join(subDir, `agent-${agentId}.jsonl`);
  if (!file || !fs.existsSync(file)) {
    row.notes.push('no subagent transcript');
    return row;
  }
  const sub = readJsonl(file);
  const entries = dedupeUsage(sub.recs);
  row.usage = entries.length ? tally(entries) : null;
  if (!row.model && entries.length) row.model = entries[entries.length - 1].model;
  const stamps = sub.recs.map((r) => ms(r?.timestamp)).filter(Number.isFinite);
  row.startMs = stamps.length ? Math.min(...stamps) : null;
  row.endMs = stamps.length ? Math.max(...stamps) : null;
  row.durationMs = stamps.length ? row.endMs - row.startMs : null;

  if (args.deep) {
    const tools = {};
    const reads = new Map();
    const problems = [];
    let handback = '';
    let lastText = '';
    for (const r of sub.recs) {
      if (r?.type === 'assistant') {
        for (const c of r.message?.content ?? []) {
          if (c?.type === 'tool_use') {
            tools[c.name] = (tools[c.name] ?? 0) + 1;
            if (c.name === 'Read' && c.input?.file_path) {
              reads.set(c.input.file_path, (reads.get(c.input.file_path) ?? 0) + 1);
              if (!readsByFile.has(c.input.file_path)) readsByFile.set(c.input.file_path, new Set());
              readsByFile.get(c.input.file_path).add(i + 1);
            }
            if (c.name === 'SubagentHandback') handback = String(c.input?.message ?? '');
          } else if (c?.type === 'text' && c.text) lastText = c.text;
        }
      } else if (r?.type === 'user') {
        for (const c of Array.isArray(r.message?.content) ? r.message.content : []) {
          if (c?.type === 'tool_result' && c.is_error) {
            const t = textOf(c.content);
            problems.push({ kind: /hook|blocked|denied|not allowed/i.test(t) ? 'hook/denied' : 'error', text: clip(t.split('\n')[0]) });
          }
        }
      }
    }
    const report = handback || lastText;
    row.tools = tools;
    row.rereads = [...reads].filter(([, n]) => n > 1).map(([f, n]) => ({ file: f, times: n }));
    row.problems = problems;
    row.status = (report.slice(0, 600).match(STATUS) ?? [null, null])[1];
    row.hasInsightCandidates = /insight candidates/i.test(report);
    row.hasQuestions = /\bquestions\b/i.test(report);
    row.reportBytes = Buffer.byteLength(report);
  }
  return row;
});

// ---------- totals ----------
const agentEntries = [];
for (const a of agents) if (a.usage) agentEntries.push(a);
const agentTotals = (() => {
  const t = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0, thinking: 0, turns: 0 };
  for (const a of agentEntries) for (const k of Object.keys(t)) t[k] += a.usage[k];
  const denom = t.input + t.cacheRead + t.cacheWrite;
  t.cacheHit = denom ? t.cacheRead / denom : null;
  return t;
})();

const starts = agents.map((a) => a.startMs).filter(Number.isFinite);
const ends = agents.map((a) => a.endMs).filter(Number.isFinite);
const spanMs = starts.length ? Math.max(...ends) - Math.min(...starts) : null;
const sumMs = agents.reduce((s, a) => s + (a.durationMs ?? 0), 0);
const parallelism = spanMs ? sumMs / spanMs : null;

const byType = new Map();
for (const a of agents) {
  const g = byType.get(a.type) ?? { type: a.type, count: 0, tokens: 0, ms: 0, models: new Set() };
  g.count++;
  g.tokens += a.usage ? a.usage.input + a.usage.cacheWrite + a.usage.cacheRead + a.usage.output : 0;
  g.ms += a.durationMs ?? 0;
  if (a.model) g.models.add(a.model);
  byType.set(a.type, g);
}

const crossReads = [...readsByFile]
  .filter(([, set]) => set.size >= 2)
  .map(([file, set]) => ({ file, agents: set.size }))
  .sort((a, b) => b.agents - a.agents)
  .slice(0, 10);

const result = {
  session: session.id,
  boundary: boundaryNote,
  linesUnparsed: main.bad,
  main: mainAvailable ? { total: tally(mainUsage), byModel: byModel(mainUsage) } : null,
  costState: costState
    ? { totalCostUSD: costState.totalCostUSD, totalDurationMs: costState.totalDuration, scope: 'whole session' }
    : null,
  agents: { count: agents.length, waves: waveOf.size, totals: agentTotals, spanMs, sumMs, parallelism },
  byType: [...byType.values()].map((g) => ({ ...g, models: [...g.models] })),
  rows: agents,
  crossReads: args.deep ? crossReads : undefined,
};

if (args.json) {
  console.log(JSON.stringify(result, null, 1));
  process.exit(0);
}

// ---------- markdown ----------
const out = [];
const P = (s = '') => out.push(s);
const pct = (x) => (x == null ? 'n/a' : `${(x * 100).toFixed(0)}%`);

P(`## Workflow metrics (session ${session.id.slice(0, 8)}, ${boundaryNote})`);
if (main.bad) P(`_${main.bad} unparsable transcript lines skipped._`);
P();
if (!mainAvailable) {
  P('**Metrics unavailable:** no assistant records with `message.usage` in range (the transcript format may have changed, or the boundary is wrong). Continue with the qualitative part only; do not invent numbers.');
} else {
  P('### Tokens');
  P('| Scope | Model | Turns | Input | Cache write | Cache read | Output | Thinking | Cache hit | Peak ctx |');
  P('|---|---|---|---|---|---|---|---|---|---|');
  for (const [model, t] of Object.entries(result.main.byModel)) {
    P(`| main | ${model} | ${t.turns} | ${fmt(t.input)} | ${fmt(t.cacheWrite)} | ${fmt(t.cacheRead)} | ${fmt(t.output)} | ${fmt(t.thinking)} | ${pct(t.cacheHit)} | ${fmt(t.peak)} |`);
  }
  if (agents.length) {
    const t = agentTotals;
    P(`| agents (${agentEntries.length}/${agents.length} with usage) | all | ${t.turns} | ${fmt(t.input)} | ${fmt(t.cacheWrite)} | ${fmt(t.cacheRead)} | ${fmt(t.output)} | ${fmt(t.thinking)} | ${pct(t.cacheHit)} | |`);
  }
  P();
  P(
    costState
      ? `Session cost-state (whole session, not just this workflow): $${Number(costState.totalCostUSD).toFixed(2)}, ${secs(costState.totalDuration)} total.`
      : 'No cost-state record: USD unavailable.',
  );
}

if (agents.length) {
  P();
  P(`### Agents: ${agents.length} launched in ${waveOf.size} wave(s)`);
  P(`Wall span of agents ${secs(spanMs)}, sum of durations ${secs(sumMs)}, parallelism factor ${parallelism ? parallelism.toFixed(1) : 'n/a'}.`);
  P();
  P('| Agent type | Runs | Tokens (all kinds) | Total time | Models |');
  P('|---|---|---|---|---|');
  for (const g of result.byType.sort((a, b) => b.tokens - a.tokens)) {
    P(`| ${g.type} | ${g.count} | ${fmt(g.tokens)} | ${secs(g.ms)} | ${g.models.join(', ') || 'n/a'} |`);
  }
  P();
  P(`### Launch order${agents.length > 60 ? ' (first 60)' : ''}`);
  const head = ['#', 'Wave', '‖', 'Type', 'Description', 'Time', 'Out tok', 'Prompt', 'Msgs'];
  if (args.deep) head.push('Status', 'Problems', 'Re-reads');
  P(`| ${head.join(' | ')} |`);
  P(`|${head.map(() => '---').join('|')}|`);
  for (const a of agents.slice(0, 60)) {
    const flag = a.promptBytes > 2048 ? ' ⚠' : '';
    const cells = [
      a.n,
      a.wave,
      a.parallel > 1 ? a.parallel : '',
      a.type + (a.background ? ' (bg)' : ''),
      clip(a.description, 40),
      secs(a.durationMs),
      a.usage ? fmt(a.usage.output) : 'n/a',
      `${(a.promptBytes / 1024).toFixed(1)}K${flag}`,
      a.sendMessages || '',
    ];
    if (args.deep) cells.push(a.status ?? '', a.problems?.length ?? '', a.rereads?.length ?? '');
    P(`| ${cells.join(' | ')} |`);
  }
  P();
  P('⚠ = prompt over 2 KB: probably pasted content instead of a path.');
  const noTranscript = agents.filter((a) => a.notes.includes('no subagent transcript')).length;
  if (noTranscript) P(`${noTranscript} agent(s) had no subagent transcript: their tokens and time are missing from the totals.`);
}

if (args.deep && agents.length) {
  P();
  P('### Deep findings');
  const withProblems = agents.filter((a) => a.problems?.length);
  if (withProblems.length) {
    P('**Errors and hook blocks:**');
    for (const a of withProblems) {
      for (const p of a.problems.slice(0, 3)) P(`- #${a.n} ${a.type}: [${p.kind}] ${p.text}`);
      if (a.problems.length > 3) P(`- #${a.n} ${a.type}: +${a.problems.length - 3} more`);
    }
  } else P('No tool errors or hook blocks.');
  const rer = agents.filter((a) => a.rereads?.length);
  if (rer.length) {
    P();
    P('**Same file read repeatedly by one agent:**');
    for (const a of rer) P(`- #${a.n} ${a.type}: ${a.rereads.slice(0, 3).map((r) => `${path.basename(r.file)}×${r.times}`).join(', ')}`);
  }
  if (crossReads.length) {
    P();
    P('**Files read by several agents (duplicated context):**');
    for (const c of crossReads) P(`- ${c.file.replace(process.cwd() + '/', '')}: ${c.agents} agents`);
  }
  const peaks = agents.filter((a) => a.usage).sort((a, b) => b.usage.peak - a.usage.peak).slice(0, 3);
  if (peaks.length) {
    P();
    P(`**Largest context peaks:** ${peaks.map((a) => `#${a.n} ${a.type} ${fmt(a.usage.peak)}`).join(', ')}.`);
  }
  // Not every agent has a status line by design (pr-skill-reviewer returns JSON lines):
  // compare against the agent's Output section before calling a missing one a defect.
  const statusByType = new Map();
  for (const a of agents) {
    const g = statusByType.get(a.type) ?? { total: 0, withStatus: 0, statuses: {} };
    g.total++;
    if (a.status) {
      g.withStatus++;
      g.statuses[a.status] = (g.statuses[a.status] ?? 0) + 1;
    }
    statusByType.set(a.type, g);
  }
  P('\n**Final report status line, by agent type:**');
  for (const [type, g] of statusByType) {
    const detail = Object.entries(g.statuses).map(([s, n]) => `${s}×${n}`).join(', ');
    P(`- ${type}: ${g.withStatus}/${g.total} have one${detail ? ` (${detail})` : ''}`);
  }
  const withIc = agents.filter((a) => a.hasInsightCandidates).length;
  P(`\nFinal reports with "Insight candidates": ${withIc}/${agents.length}.`);
}

console.log(out.join('\n'));
