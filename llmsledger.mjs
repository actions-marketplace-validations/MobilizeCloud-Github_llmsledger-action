#!/usr/bin/env node
// LLMs Ledger CLI: check an llms.txt file with the validator at llmsledger.com.
//   llmsledger check [path-or-site] [--min-score 90] [--warnings-as-errors] [--json]
//   llmsledger readiness <site> [--min-score 80] [--json]     (needs LLMSLEDGER_API_KEY)
// No dependencies; Node 18+ (built-in fetch).
import { readFile, stat } from "node:fs/promises";

export const BASE = (process.env.LLMSLEDGER_URL || "https://llmsledger.com").replace(/\/+$/, "");
const UA = "llmsledger-cli/1.0.0";

export function parseArgs(argv) {
  const out = { _: [], minScore: null, json: false, warningsAsErrors: false, key: process.env.LLMSLEDGER_API_KEY || null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--warnings-as-errors") out.warningsAsErrors = true;
    else if (a === "--min-score") out.minScore = Number(argv[++i]);
    else if (a.startsWith("--min-score=")) out.minScore = Number(a.split("=")[1]);
    else if (a === "--key") out.key = argv[++i];
    else if (a.startsWith("--key=")) out.key = a.slice(6);
    else if (a === "-h" || a === "--help") out.help = true;
    else out._.push(a);
  }
  return out;
}

async function isFile(p) {
  try { return (await stat(p)).isFile(); } catch { return false; }
}

/** Validates a local file (sent as text) or a live site (by domain or URL). */
export async function check(target, { key } = {}) {
  const headers = { "User-Agent": UA, Accept: "application/json" };
  if (key) headers.Authorization = `Bearer ${key}`;
  let res;
  if (await isFile(target)) {
    const content = await readFile(target, "utf8");
    res = await fetch(`${BASE}/validator.json`, { method: "POST", headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" }, body: content });
  } else {
    res = await fetch(`${BASE}/validator.json?url=${encodeURIComponent(target)}`, { headers });
  }
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok && !("score" in body)) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

export async function readiness(site, { key }) {
  if (!key) throw new Error("Set LLMSLEDGER_API_KEY (Dashboard > API and webhooks on llmsledger.com) or pass --key.");
  const res = await fetch(`${BASE}/api/v1/readiness?url=${encodeURIComponent(site)}`, { headers: { "User-Agent": UA, Accept: "application/json", Authorization: `Bearer ${key}` } });
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

/** Exit code for a validator report: 1 on errors (or warnings, when asked) or a score below the minimum. */
export function verdict(report, { minScore = null, warningsAsErrors = false } = {}) {
  const issues = report.issues || [];
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  if (report.error && !report.title) return 1;
  if (errors > 0) return 1;
  if (warningsAsErrors && warnings > 0) return 1;
  if (minScore != null && !Number.isNaN(minScore) && (report.score ?? 0) < minScore) return 1;
  return 0;
}

export function format(report, target) {
  const lines = [];
  const name = report.domain || target;
  if (report.error && !report.title) return `✖ ${name}: ${report.error}`;
  lines.push(`${report.valid ? "✔" : "✖"} ${name}: score ${report.score}/100${report.title ? ` · "${report.title}"` : ""} · ${report.linkCount} links in ${(report.sections || []).length} sections`);
  for (const i of report.issues || []) {
    const mark = i.severity === "error" ? "error" : i.severity === "warning" ? "warn " : "info ";
    lines.push(`  ${mark} ${i.line ? `line ${i.line}: ` : ""}${i.message}${i.fix ? `\n        fix: ${i.fix}` : ""}`);
  }
  lines.push(`  rules: ${report.rules || `${BASE}/developers#rules`}`);
  return lines.join("\n");
}

const HELP = `llmsledger: check llms.txt files with LLMs Ledger

  llmsledger check [path-or-site]   Validate a local file (default ./llms.txt, or public/llms.txt, static/llms.txt)
                                    or a live site (example.com or https://example.com/docs/llms.txt)
  llmsledger readiness <site>       AI readiness score (needs LLMSLEDGER_API_KEY)

Options
  --min-score <n>         Fail when the score is below n
  --warnings-as-errors    Fail on warnings too
  --json                  Print the raw report
  --key <key>             API key (or LLMSLEDGER_API_KEY): per-key limits instead of the per-IP limit

Exit code 1 when the file has errors (or fails the options above). Docs: ${BASE}/developers`;

async function defaultTarget() {
  for (const p of ["llms.txt", "public/llms.txt", "static/llms.txt", "docs/llms.txt", "dist/llms.txt", "build/llms.txt"])
    if (await isFile(p)) return p;
  return null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const [cmd, ...rest] = args._;
  if (args.help || !cmd) { console.log(HELP); return cmd ? 0 : (args.help ? 0 : 2); }
  try {
    if (cmd === "check") {
      const target = rest[0] || (await defaultTarget());
      if (!target) { console.error("No llms.txt found here. Pass a file path or a site: llmsledger check example.com"); return 2; }
      const report = await check(target, args);
      console.log(args.json ? JSON.stringify(report, null, 2) : format(report, target));
      return verdict(report, args);
    }
    if (cmd === "readiness") {
      if (!rest[0]) { console.error("Pass a site: llmsledger readiness example.com"); return 2; }
      const r = await readiness(rest[0], args);
      if (args.json) console.log(JSON.stringify(r, null, 2));
      else {
        console.log(`${r.domain}: AI readiness ${r.score ?? "–"}/100 (${r.band})`);
        for (const c of (r.checks || []).filter((c) => (r.toFix || []).includes(c.code)).slice(0, 8)) console.log(`  ${c.status} ${c.title}: ${c.fix || c.message}`);
        if (r.reportUrl) console.log(`  report: ${r.reportUrl}`);
      }
      return args.minScore != null && (r.score ?? 0) < args.minScore ? 1 : 0;
    }
    console.error(`Unknown command "${cmd}".\n\n${HELP}`);
    return 2;
  } catch (e) {
    console.error(`llmsledger: ${e.message}`);
    return 2;
  }
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith("llmsledger")) {
  main().then((code) => process.exit(code));
}
