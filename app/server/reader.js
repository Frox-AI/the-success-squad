// Native reader backend — actual paper/book CONTENT served as data the
// app renders itself (page images + extracted text + article blocks),
// not a viewer frame / embedded PDF / redirect to the source site.
//
//   GET /api/reader/info?url=<exact papers-index or books.json url>[&section=]
//       -> {kind:'pdf'|'article'|'metadata', pageCount, title, source,
//           attribution, hasText, sections?, blocks?, metadata?, reason?}
//   GET /api/reader/page?url=&n=&w=&section=&fmt=jpeg|png
//       -> rendered page image (pdftoppm), ETag + Range, width capped
//   GET /api/reader/text?url=&n=&section=
//       -> {page, pageCount, text, hasText} (pdftotext)
//   GET /api/reader/download?url=[&section=NN]
//       -> the document itself as an attachment, streamed through this
//          server (PDF bytes; article -> .txt; NCERT with ?section=NN
//          -> that chapter PDF, without -> all chapters merged via
//          pdfunite, cached). info also carries downloadUrl.
//          Metadata-only docs get an honest 409, never a fake file.
//   GET /api/reader/image?url=<allowlisted source>&src=<image url>
//       -> proxied article image (host must match source / known CDN)
//   GET /api/search?q=&class=&limit=
//       -> {books, papers, questions, chapters}
//   GET|POST|DELETE /api/bookmarks[/:id]      (auth, per user)
//   GET|POST|DELETE /api/notes[/:id]          (auth, per user)
//   GET|POST|DELETE /api/downloads[/:id]      (auth, per user)
//   POST /api/progress/attempt, GET /api/progress (auth, per user)
//   GET /api/reader/cache/stats
//
// How content is resolved (SSRF-safe, exact allowlist):
//   * `url` must EXACTLY match a papers-index URL or a books.json readUrl.
//   * Papers reuse paper-viewer.js through a loopback call to
//     /api/papers/view (its allowlist, embedded-PDF hunt, ZIP extraction,
//     reader extraction and Wayback fallback all apply unchanged). A PDF
//     result is rendered page-by-page here; a reader-HTML result is
//     converted to sanitized article blocks here.
//   * NCERT books: readUrl textbook.php?<code>=0-<n> -> chapter PDFs at
//     the fixed official pattern textbook/pdf/<code><nn>.pdf, fetched
//     lazily per section (the complete-book zip is ~35 MB and slow;
//     chapter PDFs are the same official files). Sections are chapters;
//     page `n` is within the section unless every section's pageCount
//     is known, in which case global addressing also works.
//   * Internet Archive / Open Library archive.org copies: metadata API
//     on the fixed archive.org host. Access-restricted (lending) items
//     are honestly kind:'metadata' — no circumvention. Unrestricted
//     items download their PDF (or djvu.txt as article fallback).
//   * Open Library work pages: editions lookup for an IA copy, else
//     kind:'metadata'.
//   * Anything else allowlisted: fetched directly with validated
//     redirects (same registrable domain / known CDN), PDF magic or
//     HTML article extraction.
//
// Cache: app/data/reader-cache/{meta,pdfs,pages,images}/, 800 MB cap,
// oldest-mtime (LRU-ish, touched on read) prune after writes.

import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync, mkdirSync, readFileSync, readdirSync, renameSync,
  statSync, unlinkSync, utimesSync, writeFileSync,
} from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import { promisify } from "node:util";

const execFileP = promisify(execFile);
const CACHE_CAP_BYTES = 800 * 1024 * 1024;
const MAX_PDF_BYTES = 80 * 1024 * 1024;
const MAX_HTML_BYTES = 6 * 1024 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const CDN_SUFFIXES = [
  "cloudfront.net", "amazonaws.com", "googleusercontent.com",
  "storage.googleapis.com", "akamaihd.net", "akamaized.net",
  "azureedge.net", "cloudinary.com", "fastly.net", "wp.com",
  "wordpress.com", "archive.org", "openlibrary.org",
];

class ReaderError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const nowIso = () => new Date().toISOString();

/* ---------------- URL safety (same pattern as paper-viewer.js) -------- */
function isPrivateHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return true;
  const version = isIP(host);
  if (version === 4) {
    const [a, b] = host.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (version === 6) {
    const h = host.toLowerCase();
    return h === "::1" || h === "::" || /^fe[89ab]/.test(h) || h.startsWith("fc") || h.startsWith("fd") ||
      h.startsWith("::ffff:127.") || h.startsWith("::ffff:10.") || h.startsWith("::ffff:192.168.");
  }
  return false;
}
function parseHttpUrl(raw) {
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  return u;
}
function registrableDomain(hostname) {
  const labels = hostname.toLowerCase().split(".").filter(Boolean);
  if (labels.length <= 2 || isIP(hostname)) return hostname.toLowerCase();
  const secondLevel = new Set(["co", "ac", "gov", "nic", "org", "net", "edu", "res", "mil"]);
  if (labels[labels.length - 1].length === 2 && secondLevel.has(labels[labels.length - 2])) {
    return labels.slice(-3).join(".");
  }
  return labels.slice(-2).join(".");
}
const isCdnHost = (host) => CDN_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`));

let fetchImplPromise = null;
function getFetchImpl() {
  if (!fetchImplPromise) {
    fetchImplPromise = (async () => {
      const proxySet = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy || process.env.HTTP_PROXY;
      try {
        const undici = await import("undici");
        if (proxySet && undici.EnvHttpProxyAgent) {
          const dispatcher = new undici.EnvHttpProxyAgent();
          return (url, opts) => undici.fetch(url, { ...opts, dispatcher });
        }
        return undici.fetch;
      } catch { return globalThis.fetch; }
    })();
  }
  return fetchImplPromise;
}

// Fetch with manual validated redirects. Cross-domain hops allowed only
// to known CDNs / archive.org family (IA download servers) unless the
// caller derived the URL from a fixed official host pattern.
async function fetchValidated(originalUrl, { timeoutMs = 30_000, accept = "*/*", method = "GET", headers = {} } = {}) {
  const doFetch = await getFetchImpl();
  const signal = AbortSignal.timeout(timeoutMs);
  let current = originalUrl;
  for (let hop = 0; hop <= 5; hop++) {
    let res;
    try {
      res = await doFetch(current.href, {
        method, redirect: "manual", signal,
        headers: { "user-agent": USER_AGENT, accept, "accept-language": "en-IN,en;q=0.9", ...headers },
      });
    } catch (err) {
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        throw new ReaderError(504, "upstream_timeout", `The source did not respond within ${Math.round(timeoutMs / 1000)}s.`);
      }
      throw new ReaderError(502, "upstream_unreachable", `Could not reach the source (${err?.cause?.code || err?.message || "network error"}).`);
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get("location");
      try { await res.body?.cancel(); } catch { /* ignore */ }
      if (!location) throw new ReaderError(502, "upstream_error", "The source sent a redirect with no destination.", { upstreamStatus: res.status });
      let target;
      try { target = new URL(location, current); } catch {
        throw new ReaderError(502, "blocked_redirect", "The source redirected to an invalid URL.");
      }
      const ok = (target.protocol === "http:" || target.protocol === "https:") && !target.username && !target.password &&
        !isPrivateHost(target.hostname) &&
        (registrableDomain(target.hostname) === registrableDomain(originalUrl.hostname) || isCdnHost(target.hostname.toLowerCase()));
      if (!ok) throw new ReaderError(502, "blocked_redirect", `The source redirected to ${target.hostname}, which is not allowed.`);
      if (hop === 5) throw new ReaderError(502, "too_many_redirects", "The source redirected too many times.");
      current = target;
      continue;
    }
    if (!res.ok) {
      try { await res.body?.cancel(); } catch { /* ignore */ }
      throw new ReaderError(502, "upstream_error", `The source returned HTTP ${res.status}.`, { upstreamStatus: res.status });
    }
    return { res, finalUrl: current };
  }
  throw new ReaderError(502, "too_many_redirects", "The source redirected too many times.");
}

async function readBodyCapped(res, capBytes, label = "content") {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > capBytes) {
    try { await res.body?.cancel(); } catch { /* ignore */ }
    throw new ReaderError(502, "too_large", `This ${label} is larger than the reader's ${Math.round(capBytes / 1024 / 1024)} MB limit.`);
  }
  const chunks = [];
  let total = 0;
  try {
    for await (const chunk of res.body) {
      total += chunk.length;
      if (total > capBytes) {
        try { await res.body.cancel(); } catch { /* ignore */ }
        throw new ReaderError(502, "too_large", `This ${label} is larger than the reader's ${Math.round(capBytes / 1024 / 1024)} MB limit.`);
      }
      chunks.push(Buffer.from(chunk));
    }
  } catch (err) {
    if (err instanceof ReaderError) throw err;
    throw new ReaderError(502, "upstream_unreachable", `The connection to the source dropped while downloading this ${label}.`);
  }
  return Buffer.concat(chunks, total);
}

// Resumable download for large files (NCERT chapter PDFs, IA books):
// some sources/proxies terminate slow transfers mid-body, so keep the
// partial bytes and resume with Range until complete (max attempts).
async function downloadBuffer(originalUrl, { capBytes, accept = "*/*", label = "content", attempts = 8, timeoutMs = 90_000, deadlineMs = 100_000 } = {}) {
  let chunks = [];
  let have = 0;
  let total = null;
  let lastError = null;
  const deadline = Date.now() + deadlineMs;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 1000) break;
    try {
      const headers = have > 0 ? { range: `bytes=${have}-` } : {};
      const { res } = await fetchValidated(originalUrl, { timeoutMs: Math.min(timeoutMs, remaining), accept, headers });
      if (have > 0 && res.status === 200) { chunks = []; have = 0; } // Range ignored: restart
      const rangeTotal = Number(res.headers.get("content-range")?.match(/\/(\d+)\s*$/)?.[1] || 0);
      const declared = Number(res.headers.get("content-length") || 0);
      if (rangeTotal) total = rangeTotal;
      else if (declared) total = have + declared;
      if (total && total > capBytes) {
        try { await res.body?.cancel(); } catch { /* ignore */ }
        throw new ReaderError(502, "too_large", `This ${label} is larger than the reader's ${Math.round(capBytes / 1024 / 1024)} MB limit.`);
      }
      let completed = true;
      try {
        for await (const chunk of res.body) {
          have += chunk.length;
          if (have > capBytes) {
            try { await res.body.cancel(); } catch { /* ignore */ }
            throw new ReaderError(502, "too_large", `This ${label} is larger than the reader's ${Math.round(capBytes / 1024 / 1024)} MB limit.`);
          }
          chunks.push(Buffer.from(chunk));
        }
      } catch (err) {
        if (err instanceof ReaderError) throw err;
        completed = false;
        lastError = err;
      }
      if (total && have >= total) return Buffer.concat(chunks, have);
      if (!total && completed) return Buffer.concat(chunks, have);
      // Incomplete: loop and resume from `have`.
    } catch (err) {
      if (err instanceof ReaderError && err.code === "too_large") throw err;
      lastError = err;
      if (attempt === attempts - 1) break;
    }
  }
  if (Date.now() >= deadline) {
    throw new ReaderError(504, "upstream_timeout",
      `The source was too slow to finish this ${label} within ${Math.round(deadlineMs / 1000)}s${total ? ` (${have} of ${total} bytes)` : ""}. Tap Retry — partial progress is kept on the server where possible.`,
      { ...(lastError instanceof ReaderError ? lastError.extra : {}) });
  }
  throw new ReaderError(502, "upstream_unreachable",
    `Could not finish downloading this ${label} from the source${total ? ` (${have} of ${total} bytes)` : ""}. Try again in a few minutes.`,
    { ...(lastError instanceof ReaderError ? lastError.extra : {}) });
}

// Parallel range download for slow per-connection sources (NCERT via
// proxy measured ~17 KB/s single-stream, 2026-12-14; https to
// ncert.nic.in fails through the proxy, http works). Splits the file
// into concurrent Range chunks, each resumable, under one hard
// deadline so a first open either completes or fails honestly —
// never hangs. Falls back to downloadBuffer when Range is unsupported.
async function downloadParallel(originalUrl, { capBytes, accept = "*/*", label = "content", deadlineMs = 100_000, connections = 6 } = {}) {
  const deadline = Date.now() + deadlineMs;
  let total = null;
  try {
    const { res } = await fetchValidated(originalUrl, {
      timeoutMs: 15_000, accept, headers: { range: "bytes=0-0" },
    });
    const m = res.headers.get("content-range")?.match(/\/(\d+)\s*$/);
    try { await res.body?.cancel(); } catch { /* ignore */ }
    if (res.status === 206 && m) total = Number(m[1]);
  } catch { /* probe failed: fall through to sequential */ }
  if (!total || total > capBytes) {
    if (total && total > capBytes) {
      throw new ReaderError(502, "too_large", `This ${label} is larger than the reader's ${Math.round(capBytes / 1024 / 1024)} MB limit.`);
    }
    return downloadBuffer(originalUrl, { capBytes, accept, label, deadlineMs: Math.max(10_000, deadline - Date.now()) });
  }
  const chunkSize = Math.max(256 * 1024, Math.ceil(total / connections));
  const ranges = [];
  for (let start = 0; start < total; start += chunkSize) {
    ranges.push({ start, end: Math.min(total - 1, start + chunkSize - 1), parts: [], have: 0 });
  }
  const fetchRange = async (r) => {
    while (r.have < r.end - r.start + 1) {
      const remaining = deadline - Date.now();
      if (remaining <= 1000) {
        throw new ReaderError(504, "upstream_timeout",
          `The source was too slow to finish this ${label} within ${Math.round(deadlineMs / 1000)}s. Tap Retry.`);
      }
      try {
        const { res } = await fetchValidated(originalUrl, {
          timeoutMs: Math.min(45_000, remaining), accept,
          headers: { range: `bytes=${r.start + r.have}-${r.end}` },
        });
        if (res.status !== 206) { // Range ignored mid-flight: cannot assemble safely
          try { await res.body?.cancel(); } catch { /* ignore */ }
          throw new ReaderError(502, "upstream_error", "The source stopped honouring range requests for this chapter.");
        }
        for await (const chunk of res.body) {
          r.parts.push(Buffer.from(chunk));
          r.have += chunk.length;
        }
      } catch (err) {
        if (err instanceof ReaderError && err.code === "upstream_error") throw err;
        if (Date.now() >= deadline) {
          throw new ReaderError(504, "upstream_timeout",
            `The source was too slow to finish this ${label} within ${Math.round(deadlineMs / 1000)}s. Tap Retry.`);
        }
        // Transient drop/timeout on this chunk: resume from r.have.
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    return Buffer.concat(r.parts, r.have);
  };
  const buffers = await Promise.all(ranges.map(fetchRange));
  const out = Buffer.concat(buffers, total);
  if (out.length !== total) {
    throw new ReaderError(502, "upstream_unreachable", `Downloaded ${out.length} of ${total} bytes for this ${label}. Tap Retry.`);
  }
  return out;
}

/* ---------------- HTML -> article blocks ------------------------------ */
function decodeEntities(s) {
  return String(s || "")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&apos;/gi, "'")
    .replace(/&[a-z]+;/gi, " ");
}
function safeCodePoint(n) {
  try { return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; } catch { return " "; }
}
const stripTags = (html) => decodeEntities(String(html).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();

function htmlToBlocks(html, sourceUrl) {
  let work = String(html)
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|iframe|object|embed|form|nav|header|footer|aside|svg|canvas|video|audio|select|button|textarea)[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(input|link|meta|base|hr)\b[^>]*>/gi, " ");
  // Prefer main/article body when present and substantial.
  const main = work.match(/<(?:main|article)\b[^>]*>([\s\S]*?)<\/(?:main|article)\s*>/i);
  if (main && stripTags(main[1]).length > 400) work = main[1];

  const blocks = [];
  const push = (block) => {
    if (blocks.length >= 500) return;
    if (block.type === "image") {
      if (!block.src) return;
    } else {
      block.text = String(block.text || "").slice(0, 4000).trim();
      if (block.type === "list") {
        block.items = (block.items || []).map((i) => String(i).slice(0, 1000).trim()).filter(Boolean).slice(0, 100);
        if (!block.items.length) return;
        delete block.text;
      } else if (!block.text) return;
    }
    const prev = blocks[blocks.length - 1];
    if (prev && prev.type === block.type && prev.text && prev.text === block.text) return;
    blocks.push(block);
  };
  const imageSrc = (raw) => {
    if (!raw) return null;
    const src = decodeEntities(raw.trim());
    if (src.startsWith("data:image/")) return src.length < 2_000_000 ? src : null;
    if (src.startsWith("/api/papers/asset?")) return src; // already proxied in-site by paper-viewer
    let u;
    try { u = new URL(src, sourceUrl); } catch { return null; }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || isPrivateHost(u.hostname) || u.username) return null;
    return `/api/reader/image?url=${encodeURIComponent(sourceUrl)}&src=${encodeURIComponent(u.href)}`;
  };

  const tokenRe = /<(h[1-6]|p|li|blockquote|pre|tr)\b[^>]*>([\s\S]*?)<\/\1\s*>|<img\b([^>]*)>/gi;
  let m;
  let pendingList = null;
  const flushList = () => { if (pendingList) { push({ type: "list", items: pendingList }); pendingList = null; } };
  while ((m = tokenRe.exec(work))) {
    if (m[3] !== undefined) {
      flushList();
      const attrs = m[3];
      const src = attrs.match(/\b(?:src|data-src|data-lazy-src)\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const alt = attrs.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const resolved = imageSrc(src?.[1] || src?.[2] || "");
      if (resolved) push({ type: "image", src: resolved, alt: stripTags(alt?.[1] || alt?.[2] || "").slice(0, 300) });
      continue;
    }
    const tag = m[1].toLowerCase();
    const inner = m[2];
    // Images nested inside a paragraph still count as content.
    const nestedImgs = [...inner.matchAll(/<img\b([^>]*)>/gi)];
    if (tag === "li") {
      const text = stripTags(inner);
      if (text) (pendingList = pendingList || []).push(text);
      continue;
    }
    flushList();
    if (tag === "tr") {
      const cells = [...inner.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]\s*>/gi)].map((c) => stripTags(c[1])).filter(Boolean);
      if (cells.length) push({ type: "paragraph", text: cells.join("  |  ") });
      continue;
    }
    const text = stripTags(inner);
    if (/^h[1-6]$/.test(tag)) push({ type: "heading", level: Number(tag[1]), text });
    else if (text) push({ type: "paragraph", text });
    for (const img of nestedImgs) {
      const src = img[1].match(/\b(?:src|data-src|data-lazy-src)\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const resolved = imageSrc(src?.[1] || src?.[2] || "");
      if (resolved) push({ type: "image", src: resolved, alt: "" });
    }
  }
  flushList();
  return blocks;
}
const blocksText = (blocks) => blocks.map((b) => b.text || (b.items || []).join("\n") || "").join("\n").trim();

function textToBlocks(text) {
  const blocks = [];
  for (const para of String(text).split(/\n\s*\n/)) {
    const clean = para.replace(/[ \t]+/g, " ").trim();
    if (clean.length < 2) continue;
    blocks.push({ type: "paragraph", text: clean.slice(0, 4000) });
    if (blocks.length >= 500) break;
  }
  return blocks;
}

/* ---------------- poppler helpers ------------------------------------- */
async function pdfInfo(pdfPath) {
  try {
    const { stdout } = await execFileP("pdfinfo", [pdfPath], { timeout: 30_000, maxBuffer: 1024 * 1024 });
    const pages = Number(stdout.match(/^Pages:\s*(\d+)/m)?.[1] || 0);
    const title = (stdout.match(/^Title:\s*(.+)$/m)?.[1] || "").trim();
    return { pageCount: pages || null, pdfTitle: title || null };
  } catch { return { pageCount: null, pdfTitle: null }; }
}
async function pdfPageText(pdfPath, n) {
  try {
    const { stdout } = await execFileP(
      "pdftotext", ["-f", String(n), "-l", String(n), "-layout", pdfPath, "-"],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );
    return stdout.replace(/\f/g, "").trim();
  } catch { return ""; }
}
async function pdfHasText(pdfPath, pageCount) {
  const last = Math.min(3, pageCount || 1);
  for (let n = 1; n <= last; n++) {
    if ((await pdfPageText(pdfPath, n)).replace(/\s/g, "").length > 20) return true;
  }
  // Some papers have a scanned cover; sample a middle page too.
  if (pageCount > 4) {
    const mid = Math.floor(pageCount / 2);
    if ((await pdfPageText(pdfPath, mid)).replace(/\s/g, "").length > 20) return true;
  }
  return false;
}

/* ---------------- route registration ---------------------------------- */
export function registerReader(app, { loadPapers, loadBooks, questions, dataDir, stateDir = dataDir, appDir, requireAuth, notExcluded }) {
  const cacheDir = process.env.READER_CACHE_DIR ? path.resolve(process.env.READER_CACHE_DIR) : path.join(stateDir, "reader-cache");
  const metaDir = path.join(cacheDir, "meta");
  const pdfDir = path.join(cacheDir, "pdfs");
  const pageDir = path.join(cacheDir, "pages");
  const imageDir = path.join(cacheDir, "images");
  for (const d of [metaDir, pdfDir, pageDir, imageDir]) mkdirSync(d, { recursive: true });

  const atomicWriteJson = (file, value) => {
    const tmp = `${file}.tmp-${process.pid}-${randomUUID()}`;
    writeFileSync(tmp, JSON.stringify(value, null, 1));
    renameSync(tmp, file);
  };
  const atomicWriteBuffer = (file, buffer) => {
    const tmp = `${file}.tmp-${process.pid}-${randomUUID()}`;
    writeFileSync(tmp, buffer);
    renameSync(tmp, file);
  };
  const touch = (file) => { try { const t = new Date(); utimesSync(file, t, t); } catch { /* best-effort */ } };

  function pruneCache() {
    try {
      const files = [];
      let total = 0;
      for (const dir of [pdfDir, pageDir, imageDir, metaDir]) {
        for (const f of readdirSync(dir)) {
          if (f.includes(".tmp-")) continue;
          const full = path.join(dir, f);
          try {
            const st = statSync(full);
            files.push({ full, size: st.size, mtimeMs: st.mtimeMs });
            total += st.size;
          } catch { /* raced delete */ }
        }
      }
      if (total <= CACHE_CAP_BYTES) return { bytes: total, files: files.length };
      files.sort((a, b) => a.mtimeMs - b.mtimeMs);
      for (const f of files) {
        if (total <= CACHE_CAP_BYTES) break;
        try { unlinkSync(f.full); total -= f.size; } catch { /* ignore */ }
      }
      return { bytes: total, files: files.length };
    } catch { return { bytes: 0, files: 0 }; }
  }
  function cacheStats() {
    let bytes = 0, files = 0, docs = 0;
    for (const dir of [pdfDir, pageDir, imageDir, metaDir]) {
      try {
        for (const f of readdirSync(dir)) {
          if (f.includes(".tmp-")) continue;
          try { bytes += statSync(path.join(dir, f)).size; files++; } catch { /* ignore */ }
          if (dir === metaDir && f.endsWith(".json") && !f.includes("-sec")) docs++;
        }
      } catch { /* ignore */ }
    }
    return { bytes, files, docs, capBytes: CACHE_CAP_BYTES, dir: cacheDir };
  }

  /* ---- allowlist (30s TTL; loadPapers reads the index files) ---- */
  let allowCache = { at: 0, papers: new Map(), books: new Map() };
  function allowlist() {
    if (Date.now() - allowCache.at < 30_000) return allowCache;
    const papers = new Map();
    for (const p of loadPapers().papers) if (p.url && !papers.has(p.url)) papers.set(p.url, p);
    const books = new Map();
    for (const b of loadBooks().books) if (b.url && !books.has(b.url)) books.set(b.url, b);
    allowCache = { at: Date.now(), papers, books };
    return allowCache;
  }
  function lookup(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") {
      throw new ReaderError(400, "missing_url", "Pass ?url=<paper or book url from /api/papers or /api/books>.");
    }
    const parsed = parseHttpUrl(rawUrl);
    if (!parsed || isPrivateHost(parsed.hostname)) {
      throw new ReaderError(403, "not_allowlisted", "Only http/https URLs from the papers index or books library can be read.");
    }
    const { papers, books } = allowlist();
    if (papers.has(rawUrl)) return { entry: papers.get(rawUrl), entryKind: "paper", parsed };
    if (books.has(rawUrl)) return { entry: books.get(rawUrl), entryKind: "book", parsed };
    throw new ReaderError(403, "not_allowlisted", "This URL is not in the papers index or books library, so the reader will not fetch it.");
  }
  const attributionOf = (entry, entryKind) =>
    entryKind === "paper"
      ? `Source: ${entry.source || "External source"}${entry.year ? ` · Session ${entry.year}` : ""} · Reading inside The Success Squad`
      : `Source: ${entry.source || "External source"}${entry.author ? ` · ${entry.author}` : ""} · Reading inside The Success Squad`;
  const baseMeta = (entry, entryKind, url) => ({
    url, entryKind,
    title: entry.title || "Untitled",
    source: entry.source || "",
    attribution: attributionOf(entry, entryKind),
    class: entry.class ?? null,
    subject: entry.subject || "",
    ...(entryKind === "book" ? { author: entry.author || "", bookId: entry.id } : { year: entry.year || "", type: entry.type || "" }),
  });

  /* ---- document resolution + cache ---- */
  const metaPathFor = (key) => path.join(metaDir, `${key}.json`);
  const pdfPathFor = (key, sectionId) => path.join(pdfDir, sectionId ? `${key}-sec${sectionId}.pdf` : `${key}.pdf`);
  const inflight = new Map();

  function readCachedDoc(key, url) {
    try {
      const doc = JSON.parse(readFileSync(metaPathFor(key), "utf8"));
      if (doc.url !== url || doc.v !== 1) return null;
      if (doc.kind === "pdf" && !doc.sections && !existsSync(pdfPathFor(key))) return null;
      touch(metaPathFor(key));
      if (doc.kind === "pdf" && !doc.sections) touch(pdfPathFor(key));
      return doc;
    } catch { return null; }
  }
  function saveDoc(key, doc) {
    atomicWriteJson(metaPathFor(key), { ...doc, v: 1, resolvedAt: doc.resolvedAt || nowIso() });
    pruneCache();
    return doc;
  }

  async function storePdfDoc(key, base, buffer, extra = {}) {
    const pdfPath = pdfPathFor(key);
    atomicWriteBuffer(pdfPath, buffer);
    const { pageCount, pdfTitle } = await pdfInfo(pdfPath);
    if (!pageCount) {
      try { unlinkSync(pdfPath); } catch { /* ignore */ }
      throw new ReaderError(502, "unreadable_pdf", "The source PDF could not be read (it may be corrupt or encrypted).");
    }
    const hasText = await pdfHasText(pdfPath, pageCount);
    return saveDoc(key, {
      ...base, kind: "pdf", pageCount, hasText, pdfBytes: buffer.length,
      ...(pdfTitle && pdfTitle.length > 2 ? { pdfTitle } : {}), ...extra,
    });
  }

  // Papers: reuse paper-viewer.js via loopback (allowlist + embedded-PDF
  // hunt + ZIP + reader extraction + Wayback fallback, unchanged).
  async function resolvePaper(key, base, url, req) {
    const port = req?.socket?.localPort || Number(process.env.PORT) || 3000;
    const doFetch = await getFetchImpl();
    let res;
    try {
      res = await doFetch(`http://127.0.0.1:${port}/api/papers/view?url=${encodeURIComponent(url)}`, {
        signal: AbortSignal.timeout(90_000),
        headers: { accept: "application/pdf,text/html,application/json" },
      });
    } catch (err) {
      throw new ReaderError(502, "upstream_unreachable", `Could not load this paper (${err?.message || "network error"}).`);
    }
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const paperKind = res.headers.get("x-paper-kind") || "";
    if (!res.ok) {
      let detail = {};
      try { detail = await res.json(); } catch { /* ignore */ }
      throw new ReaderError(res.status >= 400 && res.status < 600 ? res.status : 502,
        detail.code || "upstream_error",
        detail.error || `The source returned HTTP ${res.status} for this paper.`,
        { ...(detail.upstreamStatus ? { upstreamStatus: detail.upstreamStatus } : {}) });
    }
    const buffer = await readBodyCapped(res, MAX_PDF_BYTES, "paper");
    if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") {
      return storePdfDoc(key, base, buffer, { via: paperKind || "pdf" });
    }
    if (contentType.includes("text/html")) {
      const blocks = htmlToBlocks(buffer.toString("utf8"), url);
      const text = blocksText(blocks);
      if (text.length < 100) {
        throw new ReaderError(502, "upstream_blocked", "The source page did not contain readable paper text (it may need JavaScript or a login).");
      }
      return saveDoc(key, {
        ...base, kind: "article", pageCount: 1, hasText: true, blocks,
        textChars: text.length, via: paperKind || "reader",
      });
    }
    throw new ReaderError(502, "unsupported_content", `The source returned ${contentType || "an unknown content type"}, which the reader cannot display.`);
  }

  // NCERT: textbook.php?<code>=0-<n> -> chapter PDF sections.
  async function resolveNcert(key, base, url, parsed) {
    const m = parsed.search.match(/^\?([a-z]{2}[a-z]{2}\d)=0-(\d{1,2})$/i) ||
      parsed.search.match(/^\?([a-z0-9]{5,6})=0-(\d{1,2})$/i);
    if (!m) return null;
    const code = m[1].toLowerCase();
    const last = Math.min(Number(m[2]), 40);
    const candidates = [];
    for (let i = 0; i <= last; i++) {
      candidates.push({ id: String(i).padStart(2, "0"), n: i });
    }
    // Probe which chapter files exist (NCERT serves 200 text/html for
    // missing files, application/pdf for real chapters). Best-effort:
    // on probe failure keep every candidate; section fetch validates.
    const probed = await Promise.all(candidates.map(async (c) => {
      try {
        const target = new URL(`http://ncert.nic.in/textbook/pdf/${code}${c.id}.pdf`);
        const { res } = await fetchValidated(target, { timeoutMs: 8_000, method: "HEAD", accept: "application/pdf" });
        const ct = (res.headers.get("content-type") || "").toLowerCase();
        try { await res.body?.cancel(); } catch { /* ignore */ }
        return { ...c, exists: ct.includes("application/pdf") };
      } catch { return { ...c, exists: null }; }
    }));
    const anyKnown = probed.some((c) => c.exists === true);
    const sections = probed
      .filter((c) => !anyKnown || c.exists !== false)
      .map((c) => ({
        id: c.id,
        title: c.n === 0 ? "Prelims" : `Chapter ${c.n}`,
        pageCount: null,
        pdfUrl: `http://ncert.nic.in/textbook/pdf/${code}${c.id}.pdf`,
      }));
    if (!sections.length) return null;
    return saveDoc(key, {
      ...base, kind: "pdf", pageCount: null, pageCountKnown: false,
      hasText: null, sections, pageAddressing: "section",
      note: "NCERT chapter PDFs are fetched lazily per section; each section's pageCount is filled in once that chapter is opened.",
    });
  }

  // Internet Archive item (also used for Open Library IA copies).
  async function resolveArchiveItem(key, base, identifier, extra = {}) {
    const metaUrl = new URL(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
    const { res } = await fetchValidated(metaUrl, { timeoutMs: 30_000, accept: "application/json" });
    const data = JSON.parse((await readBodyCapped(res, MAX_HTML_BYTES, "metadata")).toString("utf8"));
    const md = data?.metadata || {};
    const files = Array.isArray(data?.files) ? data.files : [];
    const description = Array.isArray(md.description) ? md.description.join("\n") : (md.description || "");
    const metadata = {
      identifier,
      title: md.title || base.title,
      author: Array.isArray(md.creator) ? md.creator.join(", ") : (md.creator || base.author || ""),
      publisher: md.publisher || "",
      date: md.date || md.year || "",
      description: stripTags(description).slice(0, 4000),
      language: md.language || "",
      coverUrl: `https://archive.org/services/img/${encodeURIComponent(identifier)}`,
    };
    const restricted = md["access-restricted-item"] === true || md["access-restricted-item"] === "true";
    if (restricted) {
      return saveDoc(key, {
        ...base, kind: "metadata", pageCount: null, hasText: false, metadata,
        reason: "This is a lending-restricted Internet Archive item, so its full text cannot be served in-app. Metadata only.",
        ...extra,
      });
    }
    const pdfFile = files
      .filter((f) => /\.pdf$/i.test(f.name) && !/_encrypted\.pdf$/i.test(f.name) && Number(f.size || 0) > 0 && Number(f.size) <= MAX_PDF_BYTES)
      .sort((a, b) => Number(b.size) - Number(a.size))[0];
    if (pdfFile) {
      const fileUrl = new URL(`https://archive.org/download/${encodeURIComponent(identifier)}/${pdfFile.name.split("/").map(encodeURIComponent).join("/")}`);
      const buffer = await downloadBuffer(fileUrl, { capBytes: MAX_PDF_BYTES, accept: "application/pdf", label: "book" });
      if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") {
        return storePdfDoc(key, base, buffer, { metadata, iaFile: pdfFile.name, ...extra });
      }
    }
    const txtFile = files.find((f) => /_djvu\.txt$/i.test(f.name) && Number(f.size || 0) > 0 && Number(f.size) <= 20 * 1024 * 1024);
    if (txtFile) {
      const fileUrl = new URL(`https://archive.org/download/${encodeURIComponent(identifier)}/${encodeURIComponent(txtFile.name)}`);
      const text = (await downloadBuffer(fileUrl, { capBytes: 20 * 1024 * 1024, accept: "text/plain", label: "book text" })).toString("utf8");
      const pages = text.split("\f");
      const blocks = textToBlocks(text.replace(/\f/g, "\n\n"));
      if (blocksText(blocks).length > 200) {
        return saveDoc(key, {
          ...base, kind: "article", pageCount: pages.length, hasText: true,
          blocks, textChars: blocksText(blocks).length, metadata, iaFile: txtFile.name, ...extra,
        });
      }
    }
    return saveDoc(key, {
      ...base, kind: "metadata", pageCount: null, hasText: false, metadata,
      reason: "No downloadable PDF or full text is available for this Internet Archive item. Metadata only.",
      ...extra,
    });
  }

  async function resolveBook(key, base, entry, url, parsed) {
    const host = parsed.hostname.toLowerCase();
    if (host === "ncert.nic.in" || host.endsWith(".ncert.nic.in")) {
      const doc = await resolveNcert(key, base, url, parsed);
      if (doc) return doc;
    }
    const iaMatch = host === "archive.org" && parsed.pathname.match(/^\/details\/([^/]+)/);
    if (iaMatch) return resolveArchiveItem(key, base, decodeURIComponent(iaMatch[1]));
    const olMatch = host === "openlibrary.org" && parsed.pathname.match(/^\/works\/(OL\d+W)/i);
    if (olMatch) {
      // Look for an IA copy among editions; else honest metadata.
      try {
        const edUrl = new URL(`https://openlibrary.org/works/${olMatch[1]}/editions.json?limit=50`);
        const { res } = await fetchValidated(edUrl, { timeoutMs: 30_000, accept: "application/json" });
        const data = JSON.parse((await readBodyCapped(res, MAX_HTML_BYTES, "metadata")).toString("utf8"));
        const entries = data?.entries || [];
        const withIa = entries.find((e) => e.iaid || e.ocaid);
        if (withIa) return resolveArchiveItem(key, base, withIa.iaid || withIa.ocaid, { via: "openlibrary-edition" });
        const first = entries[0] || {};
        return saveDoc(key, {
          ...base, kind: "metadata", pageCount: null, hasText: false,
          metadata: {
            title: base.title, author: base.author || "",
            publisher: (first.publishers || []).join(", "),
            date: first.publish_date || "",
            description: "",
            pages: first.number_of_pages || null,
            coverUrl: entry.coverUrl || null,
          },
          reason: "Open Library lists this book but has no readable full-text copy for it. Metadata only.",
        });
      } catch (err) {
        if (err instanceof ReaderError && err.code === "upstream_error") throw err;
        return saveDoc(key, {
          ...base, kind: "metadata", pageCount: null, hasText: false,
          metadata: { title: base.title, author: base.author || "", coverUrl: entry.coverUrl || null },
          reason: "No readable full-text copy could be found for this book. Metadata only.",
        });
      }
    }
    // Generic allowlisted book URL: direct fetch, PDF or article.
    const { res, finalUrl } = await fetchValidated(parsed, {
      timeoutMs: 60_000, accept: "application/pdf,text/html,*/*;q=0.8",
    });
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const buffer = await readBodyCapped(res, MAX_PDF_BYTES, "book");
    if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") return storePdfDoc(key, base, buffer);
    if (contentType.includes("text/html") || contentType.includes("application/xhtml")) {
      const blocks = htmlToBlocks(buffer.toString("utf8"), finalUrl.href);
      const text = blocksText(blocks);
      if (text.length < 200) {
        return saveDoc(key, {
          ...base, kind: "metadata", pageCount: null, hasText: false,
          metadata: { title: base.title, author: base.author || "", coverUrl: entry.coverUrl || null },
          reason: "The book page did not contain readable full text. Metadata only.",
        });
      }
      return saveDoc(key, {
        ...base, kind: "article", pageCount: 1, hasText: true, blocks, textChars: text.length,
      });
    }
    throw new ReaderError(502, "unsupported_content", `The book source returned ${contentType || "an unknown content type"}, which the reader cannot display.`);
  }

  async function resolveDoc(rawUrl, req) {
    const { entry, entryKind, parsed } = lookup(rawUrl);
    const key = sha256(rawUrl);
    const cached = readCachedDoc(key, rawUrl);
    if (cached) return { doc: cached, key, entry, entryKind, cached: true };
    if (!inflight.has(key)) {
      const base = baseMeta(entry, entryKind, rawUrl);
      const work = (entryKind === "paper"
        ? resolvePaper(key, base, rawUrl, req)
        : resolveBook(key, base, entry, rawUrl, parsed)
      ).finally(() => inflight.delete(key));
      inflight.set(key, work);
    }
    const doc = await inflight.get(key);
    return { doc, key, entry, entryKind, cached: false };
  }

  // Ensure a section PDF (NCERT) is downloaded; returns {pdfPath, section}.
  const sectionInflight = new Map();
  function ensureSectionPdf(key, doc, sectionId) {
    const flightKey = `${key}:${sectionId}`;
    if (!sectionInflight.has(flightKey)) {
      sectionInflight.set(flightKey,
        ensureSectionPdfInner(key, doc, sectionId).finally(() => sectionInflight.delete(flightKey)));
    }
    return sectionInflight.get(flightKey);
  }
  async function ensureSectionPdfInner(key, doc, sectionId) {
    const section = (doc.sections || []).find((s) => s.id === sectionId);
    if (!section) throw new ReaderError(404, "section_not_found", `This book has no section "${sectionId}".`);
    const pdfPath = pdfPathFor(key, section.id);
    if (existsSync(pdfPath) && section.pageCount) { touch(pdfPath); return { pdfPath, section }; }
    if (!existsSync(pdfPath)) {
      const target = parseHttpUrl(section.pdfUrl);
      if (!target || target.hostname !== "ncert.nic.in") {
        throw new ReaderError(502, "unsupported_content", "This section's source is not an official NCERT chapter file.");
      }
      const buffer = await downloadParallel(target, { capBytes: MAX_PDF_BYTES, accept: "application/pdf", label: "chapter", deadlineMs: 100_000 });
      if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
        throw new ReaderError(502, "upstream_error", "NCERT did not return a PDF for this chapter (it may not exist).");
      }
      atomicWriteBuffer(pdfPath, buffer);
      section.pdfBytes = buffer.length;
    }
    const { pageCount } = await pdfInfo(pdfPath);
    if (!pageCount) throw new ReaderError(502, "unreadable_pdf", "This chapter PDF could not be read.");
    section.pageCount = pageCount;
    if (doc.hasText === null || doc.hasText === undefined) doc.hasText = await pdfHasText(pdfPath, pageCount);
    const allKnown = doc.sections.every((s) => s.pageCount);
    doc.pageCountKnown = allKnown;
    doc.pageCount = allKnown ? doc.sections.reduce((sum, s) => sum + s.pageCount, 0) : null;
    if (allKnown) doc.pageAddressing = "global-or-section";
    saveDoc(key, doc);
    return { pdfPath, section };
  }

  // Map (section, n) to a concrete PDF + page within it.
  async function locatePage(key, doc, sectionParam, n) {
    if (!doc.sections) {
      return { pdfPath: pdfPathFor(key), page: n, pageCount: doc.pageCount, section: null };
    }
    if (sectionParam) {
      const { pdfPath, section } = await ensureSectionPdf(key, doc, String(sectionParam).padStart(2, "0"));
      return { pdfPath, page: n, pageCount: section.pageCount, section };
    }
    if (doc.sections.every((s) => s.pageCount)) {
      let remaining = n;
      for (const s of doc.sections) {
        if (remaining <= s.pageCount) {
          const { pdfPath, section } = await ensureSectionPdf(key, doc, s.id);
          return { pdfPath, page: remaining, pageCount: doc.pageCount, section };
        }
        remaining -= s.pageCount;
      }
      throw new ReaderError(404, "page_not_found", `Page ${n} is beyond this book's ${doc.pageCount} pages.`);
    }
    // Page counts not all known yet: n is within the first section.
    const first = doc.sections.find((s) => s.id !== "00") || doc.sections[0];
    const { pdfPath, section } = await ensureSectionPdf(key, doc, first.id);
    return { pdfPath, page: n, pageCount: section.pageCount, section };
  }

  const publicDoc = (doc, cached) => {
    const { blocks, ...rest } = doc;
    return {
      ...rest,
      cached,
      downloadUrl: doc.kind === "metadata" ? null
        : `/api/reader/download?url=${encodeURIComponent(doc.url)}`,
      ...(doc.kind === "article" ? { blocks } : {}),
      ...(doc.sections ? { sections: doc.sections.map(({ pdfUrl, ...s }) => s) } : {}),
    };
  };
  const sendError = (res, err, extra = {}) =>
    res.status(err instanceof ReaderError ? err.status : 500).json({
      error: err.message || "Reader error.",
      code: err instanceof ReaderError ? err.code : "error",
      ...(err instanceof ReaderError ? err.extra : {}),
      ...extra,
    });

  /* ---- reader endpoints ---- */
  app.get("/api/reader/info", async (req, res) => {
    try {
      const { doc, key, cached } = await resolveDoc(req.query.url, req);
      if (req.query.section && doc.sections) {
        await ensureSectionPdf(key, doc, String(req.query.section).padStart(2, "0"));
      }
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.json(publicDoc(doc, cached));
    } catch (err) { sendError(res, err); }
  });

  app.get("/api/reader/blocks", async (req, res) => {
    try {
      const { doc, cached } = await resolveDoc(req.query.url, req);
      if (doc.kind !== "article") {
        return res.status(409).json({
          error: doc.kind === "pdf" ? "This is a PDF; use /api/reader/page and /api/reader/text." : (doc.reason || "Metadata only."),
          code: "not_article", kind: doc.kind,
        });
      }
      res.json({ kind: doc.kind, title: doc.title, source: doc.source, attribution: doc.attribution, blocks: doc.blocks, cached });
    } catch (err) { sendError(res, err); }
  });

  app.get("/api/reader/page", async (req, res) => {
    try {
      const n = Math.max(1, Number(req.query.n) || 1);
      const width = Math.min(1600, Math.max(320, Number(req.query.w) || 900));
      const fmt = req.query.fmt === "png" ? "png" : "jpeg";
      const { doc, key } = await resolveDoc(req.query.url, req);
      if (doc.kind !== "pdf") {
        return res.status(409).json({
          error: doc.kind === "article" ? "This source is an article; use /api/reader/info blocks." : (doc.reason || "Metadata only — no pages to render."),
          code: "not_pdf", kind: doc.kind,
        });
      }
      const { pdfPath, page, pageCount, section } = await locatePage(key, doc, req.query.section, n);
      if (page > pageCount) {
        return res.status(404).json({ error: `Page ${n} is beyond this document's ${pageCount} pages.`, code: "page_not_found", pageCount });
      }
      const ext = fmt === "png" ? "png" : "jpg";
      const pageFile = path.join(pageDir, `${key}${section ? `-sec${section.id}` : ""}-p${page}-w${width}.${ext}`);
      let cacheStatus = "hit";
      if (!existsSync(pageFile)) {
        cacheStatus = "miss";
        const prefix = `${pageFile}.render-${process.pid}-${randomUUID()}`;
        const args = [
          fmt === "png" ? "-png" : "-jpeg",
          ...(fmt === "jpeg" ? ["-jpegopt", "quality=82"] : []),
          "-scale-to-x", String(width), "-scale-to-y", "-1",
          "-f", String(page), "-l", String(page), "-singlefile",
          pdfPath, prefix,
        ];
        try {
          await execFileP("pdftoppm", args, { timeout: 60_000, maxBuffer: 1024 * 1024 });
        } catch {
          throw new ReaderError(502, "render_failed", `Page ${page} could not be rendered.`);
        }
        renameSync(`${prefix}.${ext}`, pageFile);
        pruneCache();
      } else touch(pageFile);
      const buffer = readFileSync(pageFile);
      const etag = `"${sha256(`${key}:${section?.id || ""}:${page}:${width}:${fmt}:${buffer.length}`)}"`;
      res.setHeader("Content-Type", fmt === "png" ? "image/png" : "image/jpeg");
      res.setHeader("ETag", etag);
      res.setHeader("Cache-Control", "private, max-age=86400");
      res.setHeader("X-Reader-Cache", cacheStatus);
      res.setHeader("X-Reader-Page", String(page));
      res.setHeader("X-Reader-Page-Count", String(pageCount));
      if (section) res.setHeader("X-Reader-Section", section.id);
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (req.headers["if-none-match"] === etag) return res.status(304).end();
      const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
      if (range && (range[1] || range[2])) {
        const start = range[1] ? Number(range[1]) : Math.max(0, buffer.length - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), buffer.length - 1) : buffer.length - 1;
        if (start > end || start >= buffer.length) {
          res.setHeader("Content-Range", `bytes */${buffer.length}`);
          return res.status(416).end();
        }
        res.status(206);
        res.setHeader("Accept-Ranges", "bytes");
        res.setHeader("Content-Range", `bytes ${start}-${end}/${buffer.length}`);
        res.setHeader("Content-Length", end - start + 1);
        return res.end(buffer.subarray(start, end + 1));
      }
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Length", buffer.length);
      return res.end(buffer);
    } catch (err) { if (!res.headersSent) sendError(res, err); }
  });

  app.get("/api/reader/text", async (req, res) => {
    try {
      const n = Math.max(1, Number(req.query.n) || 1);
      const { doc, key } = await resolveDoc(req.query.url, req);
      if (doc.kind === "metadata") {
        return res.status(409).json({ error: doc.reason || "Metadata only — no full text.", code: "metadata_only", kind: doc.kind, metadata: doc.metadata || null });
      }
      if (doc.kind === "article") {
        const text = blocksText(doc.blocks || []);
        return res.json({ kind: doc.kind, page: 1, pageCount: doc.pageCount, section: null, text, hasText: text.length > 0 });
      }
      const { pdfPath, page, pageCount, section } = await locatePage(key, doc, req.query.section, n);
      if (page > pageCount) {
        return res.status(404).json({ error: `Page ${n} is beyond this document's ${pageCount} pages.`, code: "page_not_found", pageCount });
      }
      const text = await pdfPageText(pdfPath, page);
      res.json({
        kind: doc.kind, page, pageCount,
        section: section ? { id: section.id, title: section.title } : null,
        text, hasText: text.replace(/\s/g, "").length > 0,
      });
    } catch (err) { sendError(res, err); }
  });

  app.get("/api/reader/download", async (req, res) => {
    try {
      const { doc, key } = await resolveDoc(req.query.url, req);
      const safeName = (v, fallback) =>
        String(v || fallback).replace(/[^\w\- ]+/g, " ").trim().replace(/\s+/g, "-").slice(0, 80) || fallback;
      if (doc.kind === "metadata") {
        return res.status(409).json({
          error: doc.reason || "Only catalogue details are available for this item, so there is no file to download.",
          code: "metadata_only", kind: doc.kind,
        });
      }
      if (doc.kind === "article") {
        const text = `${doc.title || "Untitled"}\n${doc.attribution || ""}\n\n${blocksText(doc.blocks || [])}\n`;
        const buffer = Buffer.from(text, "utf8");
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.setHeader("Content-Disposition", `attachment; filename="${safeName(doc.title, "article")}.txt"`);
        res.setHeader("Content-Length", buffer.length);
        res.setHeader("X-Content-Type-Options", "nosniff");
        return res.end(buffer);
      }
      // PDF: single file, one NCERT section, or all sections merged.
      let pdfPath; let label = doc.title;
      if (doc.sections && req.query.section) {
        const got = await ensureSectionPdf(key, doc, String(req.query.section).padStart(2, "0"));
        pdfPath = got.pdfPath;
        label = `${doc.title} - ${got.section.title}`;
      } else if (doc.sections) {
        pdfPath = path.join(pdfDir, `${key}-merged.pdf`);
        if (!existsSync(pdfPath)) {
          const parts = [];
          for (const section of doc.sections) {
            parts.push((await ensureSectionPdf(key, doc, section.id)).pdfPath);
          }
          const tmp = `${pdfPath}.tmp-${process.pid}-${randomUUID()}`;
          try {
            await execFileP("pdfunite", [...parts, tmp], { timeout: 120_000, maxBuffer: 1024 * 1024 });
          } catch {
            throw new ReaderError(502, "merge_failed", "The chapters could not be merged into one file. Download a single chapter instead (add &section=NN).");
          }
          renameSync(tmp, pdfPath);
          pruneCache();
        } else touch(pdfPath);
      } else {
        pdfPath = pdfPathFor(key);
      }
      const buffer = readFileSync(pdfPath);
      if (buffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
        throw new ReaderError(502, "unreadable_pdf", "The stored document is not a readable PDF.");
      }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName(label, "document")}.pdf"`);
      res.setHeader("Content-Length", buffer.length);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=86400");
      return res.end(buffer);
    } catch (err) { if (!res.headersSent) sendError(res, err); }
  });

  app.get("/api/reader/image", async (req, res) => {
    try {
      const { parsed: sourceParsed } = lookup(req.query.url);
      const src = parseHttpUrl(typeof req.query.src === "string" ? req.query.src : "");
      if (!src || isPrivateHost(src.hostname)) {
        throw new ReaderError(403, "not_allowlisted", "That image host cannot be proxied.");
      }
      const hostOk = registrableDomain(src.hostname) === registrableDomain(sourceParsed.hostname) ||
        isCdnHost(src.hostname.toLowerCase());
      if (!hostOk) {
        throw new ReaderError(403, "not_allowlisted", "Images are only proxied from the source site's own domain or a known CDN.");
      }
      const imgKey = sha256(src.href);
      const imgFile = path.join(imageDir, `${imgKey}.bin`);
      const imgMetaFile = path.join(imageDir, `${imgKey}.json`);
      let buffer = null, contentType = null, cacheStatus = "miss";
      try {
        const meta = JSON.parse(readFileSync(imgMetaFile, "utf8"));
        buffer = readFileSync(imgFile);
        if (buffer.length === meta.bytes) { contentType = meta.contentType; cacheStatus = "hit"; touch(imgFile); }
        else buffer = null;
      } catch { /* miss */ }
      if (!buffer) {
        const { res: upstream } = await fetchValidated(src, {
          timeoutMs: 30_000, accept: "image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml,*/*;q=0.5",
        });
        const ct = (upstream.headers.get("content-type") || "").toLowerCase().split(";")[0].trim();
        buffer = await readBodyCapped(upstream, MAX_IMAGE_BYTES, "image");
        if (/^image\/(png|jpeg|gif|webp|avif|svg\+xml|x-icon|bmp)$/.test(ct)) contentType = ct;
        else if (buffer.subarray(0, 4).toString("latin1") === "\x89PNG") contentType = "image/png";
        else if (buffer[0] === 0xff && buffer[1] === 0xd8) contentType = "image/jpeg";
        else throw new ReaderError(502, "unsupported_content", `Image type ${ct || "unknown"} is not proxied.`);
        atomicWriteBuffer(imgFile, buffer);
        atomicWriteJson(imgMetaFile, { url: src.href, contentType, bytes: buffer.length, fetchedAt: nowIso() });
        pruneCache();
      }
      const etag = `"${imgKey}"`;
      res.setHeader("Content-Type", contentType);
      res.setHeader("ETag", etag);
      res.setHeader("Cache-Control", "private, max-age=86400");
      res.setHeader("X-Reader-Cache", cacheStatus);
      res.setHeader("X-Content-Type-Options", "nosniff");
      if (contentType.includes("svg")) res.setHeader("Content-Security-Policy", "sandbox");
      if (req.headers["if-none-match"] === etag) return res.status(304).end();
      res.setHeader("Content-Length", buffer.length);
      return res.end(buffer);
    } catch (err) { if (!res.headersSent) sendError(res, err); }
  });

  app.get("/api/reader/cache/stats", (req, res) => res.json(cacheStats()));

  /* ---- search across books / papers / questions / chapters ---- */
  let curriculumCache = { mtimeMs: -1, chapters: [] };
  function loadChapters() {
    const file = path.join(dataDir, "curriculum.json");
    let st = null;
    try { st = statSync(file); } catch { /* missing */ }
    if (!st) return [];
    if (st.mtimeMs === curriculumCache.mtimeMs) return curriculumCache.chapters;
    let raw = {};
    try { raw = JSON.parse(readFileSync(file, "utf8")); } catch { raw = {}; }
    const bandClasses = { "1-2": [1, 2], "3-5": [3, 4, 5], "6-8": [6, 7, 8], "9-10": [9, 10] };
    const chapters = (raw.chapters || [])
      .filter((c) => notExcluded(c.subject) && notExcluded(c.title))
      .map((c) => ({
        title: c.title, subject: c.subject, band: c.band || null,
        classes: c.classes || bandClasses[c.band] || (c.class ? [c.class] : []),
        class: c.class ?? null,
        topics: (c.topics || []).filter(notExcluded),
      }));
    curriculumCache = { mtimeMs: st.mtimeMs, chapters };
    return chapters;
  }
  const score = (q, title, rest) => {
    const t = String(title || "").toLowerCase();
    const r = String(rest || "").toLowerCase();
    let s = 0;
    if (t === q) s += 100;
    if (t.startsWith(q)) s += 50;
    if (t.includes(q)) s += 30;
    for (const token of q.split(/\s+/).filter(Boolean)) {
      if (t.includes(token)) s += 8;
      if (r.includes(token)) s += 2;
    }
    return s;
  };
  app.get("/api/search", (req, res) => {
    const q = String(req.query.q || "").trim().toLowerCase();
    if (q.length < 2) return res.status(400).json({ error: "Pass ?q= with at least 2 characters." });
    if (!notExcluded(q)) return res.json({ q, class: null, total: 0, books: [], papers: [], questions: [], chapters: [] });
    const cls = req.query.class ? Number(req.query.class) : null;
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const { papers, books } = allowlist();

    const bookHits = [...books.values()]
      .filter((b) => !cls || Number(b.class) === cls)
      .map((b) => ({ b, s: score(q, b.title, `${b.subject} ${b.author || ""} ${b.source}`) }))
      .filter((x) => x.s > 0).sort((a, b2) => b2.s - a.s).slice(0, limit)
      .map(({ b }) => ({
        id: b.id, title: b.title, author: b.author || "", class: b.class ?? null,
        subject: b.subject, source: b.source, url: b.url, coverUrl: b.coverUrl || null,
      }));
    const paperHits = [...papers.values()]
      .filter((p) => !cls || Number(p.class) === cls)
      .map((p) => ({ p, s: score(q, p.title, `${p.subject} ${p.source} ${p.year || ""} ${p.type || ""}`) }))
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit)
      .map(({ p }) => ({
        title: p.title, class: p.class ?? null, subject: p.subject,
        year: p.year || "", type: p.type || "", source: p.source, url: p.url,
      }));
    const questionHits = questions
      .filter((item) => !cls || Number(item.class) === cls)
      .map((item) => ({ item, s: score(q, item.question_en, `${item.subject} ${item.chapter || ""}`) }))
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit)
      .map(({ item }) => ({
        id: item.id, class: item.class, subject: item.subject, chapter: item.chapter || "",
        difficulty: item.difficulty || "", type: item.type || "", question: item.question_en,
      }));
    const chapterHits = loadChapters()
      .filter((c) => !cls || c.classes.includes(cls))
      .map((c) => ({ c, s: score(q, c.title, `${c.subject} ${c.topics.join(" ")}`) }))
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, limit)
      .map(({ c }) => c);
    res.json({
      q, class: cls,
      total: bookHits.length + paperHits.length + questionHits.length + chapterHits.length,
      books: bookHits, papers: paperHits, questions: questionHits, chapters: chapterHits,
    });
  });

  /* ---- per-user stores: bookmarks / notes / downloads / progress ---- */
  function makeStore(filename) {
    const file = path.join(stateDir, filename); // per-user sync stores are writable state
    // Read fresh per operation (same pattern as extras.js): other
    // modules write these files too (exam.js posts progress attempts),
    // and a startup-cached copy would hide or overwrite their writes.
    const load = () => {
      try {
        const parsed = JSON.parse(readFileSync(file, "utf8"));
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
      } catch { /* first run */ }
      return {};
    };
    return {
      list(userId) {
        const data = load();
        return Array.isArray(data[userId]) ? data[userId] : [];
      },
      save(userId, items) {
        const data = load();
        data[userId] = items;
        atomicWriteJson(file, data);
      },
    };
  }
  const bookmarks = makeStore("bookmarks.json");
  const notes = makeStore("notes.json");
  const downloads = makeStore("downloads.json");
  const progressStore = makeStore("progress.json");

  const cleanStr = (v, max) => String(v ?? "").trim().slice(0, max);
  function validateRef(body) {
    const type = ["paper", "book", "chapter", "question"].includes(body?.type) ? body.type : (body?.url ? "paper" : "chapter");
    const url = cleanStr(body?.url, 2000);
    if (url) lookup(url); // throws 403 unless exact allowlist match
    const ref = cleanStr(body?.ref, 300);
    if (!url && !ref && !body?.title) {
      throw new ReaderError(400, "missing_ref", "Pass url (paper/book) or ref/title (chapter/question).");
    }
    return {
      type, url: url || null, ref: ref || null,
      title: cleanStr(body?.title, 300),
      class: body?.class == null ? null : Number(body.class) || null,
      subject: cleanStr(body?.subject, 80),
      source: cleanStr(body?.source, 120),
      page: body?.page == null ? null : Math.max(1, Number(body.page) || 1),
      section: body?.section == null ? null : cleanStr(body.section, 20),
    };
  }

  function registerCrud(basePath, store, buildItem, dedupeKey) {
    app.get(basePath, requireAuth, (req, res) => {
      res.json({ items: store.list(req.user.id), total: store.list(req.user.id).length });
    });
    app.post(basePath, requireAuth, (req, res) => {
      try {
        const item = { id: randomUUID(), ...buildItem(req.body || {}), createdAt: nowIso(), updatedAt: nowIso() };
        let items = store.list(req.user.id);
        if (dedupeKey) {
          const key = dedupeKey(item);
          const existing = items.find((i) => dedupeKey(i) === key);
          if (existing) return res.json({ item: existing, duplicate: true });
        }
        items = [item, ...items].slice(0, 1000);
        store.save(req.user.id, items);
        res.status(201).json({ item });
      } catch (err) { sendError(res, err); }
    });
    app.delete(`${basePath}/:id`, requireAuth, (req, res) => {
      const items = store.list(req.user.id);
      const next = items.filter((i) => i.id !== req.params.id);
      if (next.length === items.length) return res.status(404).json({ error: "Not found." });
      store.save(req.user.id, next);
      res.json({ ok: true, total: next.length });
    });
    app.delete(basePath, requireAuth, (req, res) => {
      // Delete by url/ref query (client may not track ids).
      const url = typeof req.query.url === "string" ? req.query.url : null;
      const ref = typeof req.query.ref === "string" ? req.query.ref : null;
      if (!url && !ref) return res.status(400).json({ error: "Pass ?url= or ?ref=, or DELETE /:id." });
      const items = store.list(req.user.id);
      const next = items.filter((i) => (url ? i.url !== url : i.ref !== ref));
      store.save(req.user.id, next);
      res.json({ ok: true, removed: items.length - next.length, total: next.length });
    });
  }

  registerCrud("/api/bookmarks", bookmarks,
    (body) => validateRef(body),
    (i) => `${i.type}|${i.url || i.ref || i.title}|${i.section || ""}|${i.page || ""}`);
  registerCrud("/api/notes", notes, (body) => {
    const text = cleanStr(body?.text, 5000);
    if (!text) throw new ReaderError(400, "missing_text", "Note text is required.");
    return { ...validateRef(body), text };
  }, null);
  registerCrud("/api/downloads", downloads, (body) => ({
    ...validateRef(body),
    kind: cleanStr(body?.kind, 20) || null,
    bytes: body?.bytes == null ? null : Math.max(0, Number(body.bytes) || 0),
    pageCount: body?.pageCount == null ? null : Math.max(0, Number(body.pageCount) || 0),
  }), (i) => `${i.url || i.ref || i.title}`);

  app.patch("/api/notes/:id", requireAuth, (req, res) => {
    const items = notes.list(req.user.id);
    const item = items.find((i) => i.id === req.params.id);
    if (!item) return res.status(404).json({ error: "Note not found." });
    if (req.body?.text !== undefined) {
      const text = cleanStr(req.body.text, 5000);
      if (!text) return res.status(400).json({ error: "Note text cannot be empty." });
      item.text = text;
    }
    if (req.body?.title !== undefined) item.title = cleanStr(req.body.title, 300);
    item.updatedAt = nowIso();
    notes.save(req.user.id, items);
    res.json({ item });
  });

  const istDate = (date = new Date()) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  app.post("/api/progress/attempt", requireAuth, (req, res) => {
    const body = req.body || {};
    if (typeof body.correct !== "boolean") {
      return res.status(400).json({ error: "Pass correct: true|false." });
    }
    const subject = cleanStr(body.subject, 80);
    if (subject && !notExcluded(subject)) return res.status(400).json({ error: "That subject is not offered here." });
    const attempt = {
      id: randomUUID(),
      questionId: body.questionId == null ? null : cleanStr(body.questionId, 120),
      subject: subject || "General",
      class: body.class == null ? null : Number(body.class) || null,
      chapter: cleanStr(body.chapter, 200),
      correct: body.correct,
      source: cleanStr(body.source, 60) || "practice",
      date: istDate(),
      createdAt: nowIso(),
    };
    const items = [...progressStore.list(req.user.id), attempt].slice(-5000);
    progressStore.save(req.user.id, items);
    res.status(201).json({ attempt, totalAttempts: items.length });
  });
  app.get("/api/progress", requireAuth, (req, res) => {
    const items = progressStore.list(req.user.id);
    const bySubject = {}, byClass = {}, days = {};
    let correct = 0;
    for (const a of items) {
      if (a.correct) correct++;
      const s = bySubject[a.subject] = bySubject[a.subject] || { attempts: 0, correct: 0 };
      s.attempts++; if (a.correct) s.correct++;
      if (a.class != null) {
        const c = byClass[a.class] = byClass[a.class] || { attempts: 0, correct: 0 };
        c.attempts++; if (a.correct) c.correct++;
      }
      days[a.date] = (days[a.date] || 0) + 1;
    }
    for (const bucket of [...Object.values(bySubject), ...Object.values(byClass)]) {
      bucket.accuracy = bucket.attempts ? Math.round((bucket.correct / bucket.attempts) * 1000) / 10 : 0;
    }
    // Streaks over IST calendar dates.
    const activeDays = Object.keys(days).sort();
    let longest = 0, run = 0, prev = null;
    for (const day of activeDays) {
      const t = Date.parse(`${day}T00:00:00Z`);
      run = prev !== null && t - prev === 86_400_000 ? run + 1 : 1;
      longest = Math.max(longest, run);
      prev = t;
    }
    const today = istDate();
    const yesterday = istDate(new Date(Date.now() - 86_400_000));
    let current = 0;
    if (days[today] || days[yesterday]) {
      let cursor = days[today] ? today : yesterday;
      while (days[cursor]) {
        current++;
        cursor = istDate(new Date(Date.parse(`${cursor}T12:00:00+05:30`) - 86_400_000));
      }
    }
    res.json({
      totalAttempts: items.length,
      correct,
      accuracy: items.length ? Math.round((correct / items.length) * 1000) / 10 : 0,
      bySubject, byClass, days,
      streak: { current, longest, lastActiveDate: activeDays[activeDays.length - 1] || null },
      recent: items.slice(-20).reverse(),
      // Mobile-client shape so local attempts merge with synced ones
      // (features.tsx syncList expects an attempts/progress array).
      attempts: items.slice(-1500).map((a) => ({
        id: a.clientId || a.id,
        at: Number(a.at) || Date.parse(a.createdAt || "") || 0,
        subject: a.subject, chapter: a.chapter || "",
        correct: !!a.correct, source: a.source || "practice",
      })).filter((a) => a.id && a.at),
    });
  });
}
