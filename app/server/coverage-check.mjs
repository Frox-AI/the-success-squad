// Coverage check for the in-site paper viewer.
// Samples papers from EVERY source in ../../papers-index/papers.json
// (stratified evenly across each source's list), requests each through
// GET /api/papers/view on a running server, and classifies the result
// as pdf / pdf-extracted / reader / fail+reason. Prints a per-source
// table plus an extrapolated in-site total out of the full index.
//
// Usage:  PORT=3100 node server/index.js &
//         node server/coverage-check.mjs [baseUrl] [jsonOutPath]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const base = process.argv[2] || "http://localhost:3100";
const jsonOut = process.argv[3] || "";
const root = path.dirname(fileURLToPath(import.meta.url));
const papers = JSON.parse(readFileSync(path.join(root, "..", "..", "papers-index", "papers.json"), "utf8"));

const SAMPLE_SIZES = {
  StudiesToday: 24,
  "CBSE Academic (official)": 12,
  LearnCBSE: 12,
  Vedantu: 12,
  "CBSE (official previous-year papers)": 12,
  KopyKitab: 10,
  Extramarks: 8,
  myCBSEguide: 8,
  "Jagran Josh": 8,
  CBSETuts: 8,
  Adda247: 6,
  Oliveboard: 6,
  "Hindustan Times Education": 6,
  "CBSEAcademic.in (independent)": 6,
  SchoolMyKids: 5,
};

const bySource = new Map();
for (const p of papers) {
  if (!bySource.has(p.source)) bySource.set(p.source, []);
  bySource.get(p.source).push(p);
}

const jobs = [];
for (const [source, list] of bySource) {
  const n = Math.min(list.length, SAMPLE_SIZES[source] || 5);
  for (let i = 0; i < n; i++) {
    const idx = Math.floor((i + 0.5) * (list.length / n));
    jobs.push({ source, paper: list[idx] });
  }
}

async function check(job) {
  const url = `${base}/api/papers/view?url=${encodeURIComponent(job.paper.url)}`;
  const started = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(45_000) });
    const buf = Buffer.from(await res.arrayBuffer());
    if (!res.ok) {
      let code = `http_${res.status}`;
      try { code = JSON.parse(buf.toString("utf8")).code || code; } catch { /* keep */ }
      return { ...job, ok: false, kind: "fail", reason: code, status: res.status, bytes: buf.length, ms: Date.now() - started };
    }
    const kind = res.headers.get("x-paper-kind") || "unknown";
    const magicOk = kind === "reader" ? buf.subarray(0, 15).toString("utf8").includes("<!DOCTYPE") : buf.subarray(0, 5).toString("latin1") === "%PDF-";
    return {
      ...job, ok: magicOk, kind: magicOk ? kind : "fail", reason: magicOk ? "" : "bad_magic",
      status: res.status, bytes: buf.length, cache: res.headers.get("x-paper-cache"), ms: Date.now() - started,
    };
  } catch (err) {
    return { ...job, ok: false, kind: "fail", reason: err.name === "TimeoutError" ? "client_timeout" : String(err.message), status: 0, bytes: 0, ms: Date.now() - started };
  }
}

const results = [];
let cursor = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < jobs.length) {
    const job = jobs[cursor++];
    const r = await check(job);
    results.push(r);
    console.log(`${r.ok ? "OK " : "FAIL"} ${r.source} | ${r.kind}${r.reason ? ` (${r.reason})` : ""} | ${r.bytes}B | ${r.paper.title.slice(0, 70)}`);
  }
}));

console.log("\n=== Per-source coverage (sampled) ===");
let estTotal = 0;
const summary = {};
for (const [source, list] of [...bySource.entries()].sort((a, b) => b[1].length - a[1].length)) {
  const rs = results.filter((r) => r.source === source);
  const counts = {};
  for (const r of rs) counts[r.kind] = (counts[r.kind] || 0) + 1;
  const ok = rs.filter((r) => r.ok).length;
  const est = Math.round((ok / rs.length) * list.length);
  estTotal += est;
  summary[source] = { indexTotal: list.length, sampled: rs.length, ok, counts, estimatedInSite: est,
    failures: rs.filter((r) => !r.ok).map((r) => ({ title: r.paper.title, url: r.paper.url, reason: r.reason, status: r.status })) };
  console.log(`${source}: sampled ${rs.length}/${list.length} | pdf ${counts.pdf || 0} pdf-extracted ${counts["pdf-extracted"] || 0} reader ${counts.reader || 0} fail ${counts.fail || 0} | est. in-site ${est}/${list.length}`);
}
console.log(`\nEstimated in-site viewable: ${estTotal}/${papers.length} (sampled ${results.length}, ok ${results.filter((r) => r.ok).length})`);
if (jsonOut) {
  writeFileSync(jsonOut, JSON.stringify({ generatedAt: new Date().toISOString(), base, indexTotal: papers.length, sampled: results.length, estimatedInSite: estTotal, summary }, null, 1));
  console.log(`Wrote ${jsonOut}`);
}
