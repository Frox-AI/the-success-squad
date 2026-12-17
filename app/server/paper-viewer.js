// Paper viewer proxy — EVERY indexed paper opens INSIDE The Success
// Squad. No paper's reading path redirects to the source site.
//
//   GET /api/papers/view?url=<exact index url>[&download=1]
//       -> PDF (kind: pdf | pdf-extracted) or sanitized reader HTML
//          (kind: reader). Headers: X-Paper-Kind, X-Paper-Source,
//          X-Paper-Title, X-Paper-Cache: hit|miss.
//   GET /api/papers/view/meta?url=<exact index url>
//       -> {allowed, kind: pdf|html|zip|unknown, source, title, ...}
//   GET /api/papers/asset?id=<sha256>
//       -> image/CSS/font/PDF asset referenced by a fetched paper page.
//          Only assets registered while rendering an allowlisted paper
//          can be fetched (registry files in .paper-cache/assets/).
//
// How each paper is made viewable in-site:
//   * Direct PDF            -> proxied + disk-cached, inline viewer.
//   * ZIP (CBSE prev-year)  -> PDF extracted from the archive server-side.
//   * HTML page with a linked/embedded PDF (few candidates, scored
//     against the paper title) -> that PDF is proxied in-site
//     (X-Paper-Kind: pdf-extracted); the mapping is cached with the body.
//   * Other HTML            -> readable content extracted into an in-site
//     reader (attribution banner: source + session), scripts/forms/nav
//     stripped, images rewritten through the asset proxy, links to other
//     indexed papers rewritten to /api/papers/view, PDF links rewritten
//     to the asset proxy, other external links de-linked (text kept).
//
// Security (SSRF):
//   * `url` must EXACTLY match a `url` in the loaded papers index
//     (papers-index/*.json, or the CBSE seed). Else 403. http/https only,
//     no localhost/private/reserved hosts.
//   * Redirects followed manually (max 5); every hop http/https,
//     non-private, same registrable domain as the indexed URL (or known
//     CDN suffix / CBSE source family).
//   * Embedded-PDF and asset URLs must have been referenced by a fetched
//     allowlisted page, be http/https on a public host, and (for PDFs)
//     pass %PDF magic validation. No cookies/credentials are ever sent.
//   * Reader HTML is served with `Content-Security-Policy: sandbox`
//     (opaque origin, no script execution) since it shares our origin.
//   * Caps: PDF/binary 30 MB, HTML 5 MB, asset 10 MB (CSS 2 MB),
//     disk cache 500 MB total with oldest-first eviction, 20 s timeout.
//
// Egress proxy: where outbound traffic must use http_proxy/https_proxy
// (this VM), Node's global fetch only honours it when started with
// NODE_USE_ENV_PROXY=1, so we use undici fetch + EnvHttpProxyAgent
// whenever a proxy env var is present; otherwise a plain direct fetch.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { isIP } from "node:net";
import path from "node:path";
import { inflateRawSync } from "node:zlib";

const CACHE_VERSION = 5;
const MAX_PDF_BYTES = 30 * 1024 * 1024;
const MAX_HTML_BYTES = 5 * 1024 * 1024;
const MAX_ASSET_BYTES = 10 * 1024 * 1024;
const MAX_CSS_BYTES = 2 * 1024 * 1024;
const MAX_CACHE_BYTES = 500 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 20_000;
const MAX_REDIRECTS = 5;
const MAX_ASSETS_PER_PAGE = 200;

const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

const KNOWN_CDN_SUFFIXES = [
  "cloudfront.net", "amazonaws.com", "googleusercontent.com",
  "storage.googleapis.com", "akamaihd.net", "akamaized.net",
  "azureedge.net", "cloudinary.com", "fastly.net", "wp.com", "wordpress.com",
];
const SOURCE_FAMILIES = [
  ["cbseacademic.nic.in", "cbse.gov.in"],
  ["www.adda247.com", "adda247.com", "www.careersadda.in", "careersadda.in"], // Adda247 rebrand redirect
];

class ViewError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

/* ---------------- allowlist (cached, mtime-checked) ---------------- */

export function createAllowlist(loadPapers, signaturePaths) {
  let cache = { signature: null, map: new Map(), origin: null };
  function signature() {
    const parts = [];
    for (const p of signaturePaths) {
      try {
        const st = statSync(p);
        if (st.isDirectory()) {
          for (const f of readdirSync(p).filter((x) => x.endsWith(".json")).sort()) {
            const s = statSync(path.join(p, f));
            parts.push(`${f}:${s.mtimeMs}:${s.size}`);
          }
        } else parts.push(`${p}:${st.mtimeMs}:${st.size}`);
      } catch { parts.push(`${p}:missing`); }
    }
    return parts.join("|");
  }
  function get() {
    const sig = signature();
    if (sig !== cache.signature) {
      const { papers, origin } = loadPapers();
      const map = new Map();
      for (const paper of papers) if (paper.url && !map.has(paper.url)) map.set(paper.url, paper);
      cache = { signature: sig, map, origin };
    }
    return cache;
  }
  return { get };
}

/* ---------------- URL safety helpers ---------------- */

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

function redirectAllowed(original, target) {
  if (isPrivateHost(target.hostname)) return false;
  const from = original.hostname.toLowerCase();
  const to = target.hostname.toLowerCase();
  if (from === to) return true;
  if (registrableDomain(from) === registrableDomain(to)) return true;
  if (SOURCE_FAMILIES.some((fam) => fam.includes(from) && fam.includes(to))) return true;
  return KNOWN_CDN_SUFFIXES.some((s) => to === s || to.endsWith(`.${s}`));
}

function guessKind(urlString) {
  let pathname = "";
  try { pathname = new URL(urlString).pathname.toLowerCase(); } catch { return "unknown"; }
  if (pathname.endsWith(".pdf")) return "pdf";
  if (pathname.endsWith(".zip")) return "zip";
  if (pathname.endsWith(".xml")) return "xml";
  const last = pathname.split("/").pop() || "";
  if (!last.includes(".") || /\.(html?|php|aspx)$/.test(last)) return "html";
  return "unknown";
}

/* ---------------- upstream fetch (proxy-aware) ---------------- */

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
      } catch {
        return globalThis.fetch; // honours NODE_USE_ENV_PROXY if set
      }
    })();
  }
  return fetchImplPromise;
}

const ACCEPT = {
  pdf: "application/pdf,*/*;q=0.8",
  zip: "application/zip,application/octet-stream,*/*;q=0.8",
  asset: "image/avif,image/webp,image/png,image/jpeg,image/gif,image/svg+xml,text/css,font/woff2,application/pdf,*/*;q=0.8",
  html: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
};

// Fetch with manual, validated redirects. `allowCrossDomain` is only for
// URLs referenced by an allowlisted page (embedded PDF / asset): hops
// must still be http/https on a public host.
async function fetchUpstream(originalUrl, { signal, accept = ACCEPT.html, allowCrossDomain = false } = {}) {
  const doFetch = await getFetchImpl();
  let current = originalUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res;
    try {
      res = await doFetch(current.href, {
        redirect: "manual",
        signal,
        headers: {
          "user-agent": USER_AGENT,
          accept,
          "accept-language": "en-IN,en;q=0.9,hi;q=0.8",
          referer: `${originalUrl.origin}/`,
        },
      });
    } catch (err) {
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        throw new ViewError(504, "upstream_timeout", `The source site did not respond within ${UPSTREAM_TIMEOUT_MS / 1000}s.`);
      }
      throw new ViewError(502, "upstream_unreachable", `Could not reach the source site (${err?.cause?.code || err?.message || "network error"}).`);
    }
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const location = res.headers.get("location");
      try { await res.body?.cancel(); } catch { /* ignore */ }
      if (!location) throw new ViewError(502, "upstream_error", "The source site sent a redirect with no destination.", { upstreamStatus: res.status });
      let target;
      try { target = new URL(location, current); } catch {
        throw new ViewError(502, "blocked_redirect", "The source site redirected to an invalid URL.", { upstreamStatus: res.status });
      }
      const ok = (target.protocol === "http:" || target.protocol === "https:") && !target.username && !target.password &&
        !isPrivateHost(target.hostname) && (allowCrossDomain || redirectAllowed(originalUrl, target));
      if (!ok) {
        throw new ViewError(502, "blocked_redirect", `The source site redirected to ${target.hostname}, which is not allowed through the viewer.`, { upstreamStatus: res.status, redirectHost: target.hostname });
      }
      if (hop === MAX_REDIRECTS) throw new ViewError(502, "too_many_redirects", "The source site redirected too many times.");
      current = target;
      continue;
    }
    if (!res.ok) {
      try { await res.body?.cancel(); } catch { /* ignore */ }
      throw new ViewError(502, "upstream_error", `The source site returned HTTP ${res.status} for this paper.`, { upstreamStatus: res.status });
    }
    return { res, finalUrl: current };
  }
  throw new ViewError(502, "too_many_redirects", "The source site redirected too many times.");
}

async function readBodyCapped(res, capBytes, signal) {
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > capBytes) {
    try { await res.body?.cancel(); } catch { /* ignore */ }
    throw new ViewError(502, "too_large", `This paper is larger than the viewer's ${Math.round(capBytes / 1024 / 1024)} MB limit.`);
  }
  const chunks = [];
  let total = 0;
  try {
    for await (const chunk of res.body) {
      total += chunk.length;
      if (total > capBytes) {
        try { await res.body.cancel(); } catch { /* ignore */ }
        throw new ViewError(502, "too_large", `This paper is larger than the viewer's ${Math.round(capBytes / 1024 / 1024)} MB limit.`);
      }
      chunks.push(Buffer.from(chunk));
    }
  } catch (err) {
    if (err instanceof ViewError) throw err;
    if (err?.name === "TimeoutError" || err?.name === "AbortError" || signal?.aborted) {
      throw new ViewError(504, "upstream_timeout", `The source site did not finish sending this paper within ${UPSTREAM_TIMEOUT_MS / 1000}s.`);
    }
    throw new ViewError(502, "upstream_unreachable", "The connection to the source site dropped while downloading this paper.");
  }
  return Buffer.concat(chunks, total);
}

/* ---------------- tiny HTML parser (for reader extraction) ---------------- */

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const RAW_TAGS = new Set(["script", "style", "textarea", "title", "noscript"]);
const AUTO_CLOSE = { p: ["p", "div", "section", "article", "table", "ul", "ol", "h1", "h2", "h3", "h4", "blockquote", "pre"], li: ["li"], tr: ["tr"], td: ["td", "th", "tr"], th: ["td", "th", "tr"], option: ["option"], dt: ["dt", "dd"], dd: ["dt", "dd"] };

function parseAttrs(s) {
  const attrs = {};
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>=]+)))?/g;
  let m;
  while ((m = re.exec(s))) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return attrs;
}

// Node: {tag, attrs, children} | {text}
function parseHtml(html) {
  const root = { tag: "#root", attrs: {}, children: [] };
  const stack = [root];
  const top = () => stack[stack.length - 1];
  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf("<", i);
    if (lt === -1) { top().children.push({ text: html.slice(i) }); break; }
    if (lt > i) top().children.push({ text: html.slice(i, lt) });
    if (html.startsWith("<!--", lt)) {
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? html.length : end + 3;
      continue;
    }
    const gt = html.indexOf(">", lt);
    if (gt === -1) { top().children.push({ text: html.slice(lt) }); break; }
    const rawTag = html.slice(lt + 1, gt);
    i = gt + 1;
    if (/^[!?]/.test(rawTag)) continue; // doctype / PI
    const closeMatch = rawTag.match(/^\/\s*([a-zA-Z][\w-]*)/);
    if (closeMatch) {
      const name = closeMatch[1].toLowerCase();
      for (let s = stack.length - 1; s > 0; s--) {
        if (stack[s].tag === name) { stack.length = s; break; }
      }
      continue;
    }
    const openMatch = rawTag.match(/^([a-zA-Z][\w-]*)([\s\S]*)$/);
    if (!openMatch) { top().children.push({ text: `<${rawTag}>` }); continue; }
    const name = openMatch[1].toLowerCase();
    const selfClosing = /\/\s*$/.test(openMatch[2]);
    for (const [open, closers] of Object.entries(AUTO_CLOSE)) {
      if (top().tag === open && closers.includes(name)) stack.pop();
    }
    const node = { tag: name, attrs: parseAttrs(openMatch[2].replace(/\/\s*$/, "")), children: [] };
    top().children.push(node);
    if (VOID_TAGS.has(name) || selfClosing) continue;
    if (RAW_TAGS.has(name)) {
      const closeRe = new RegExp(`</${name}\\s*>`, "i");
      const rest = html.slice(i);
      const cm = rest.match(closeRe);
      if (cm) {
        node.children.push({ text: rest.slice(0, cm.index) });
        i += cm.index + cm[0].length;
      } else {
        node.children.push({ text: rest });
        i = html.length;
      }
      continue;
    }
    stack.push(node);
  }
  return root;
}

function decodeEntities(s) {
  return s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos|nbsp);/g, (m, e) => {
    if (e === "amp") return "&";
    if (e === "lt") return "<";
    if (e === "gt") return ">";
    if (e === "quot") return '"';
    if (e === "apos") return "'";
    if (e === "nbsp") return " ";
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : m;
  });
}

function textOf(node) {
  if (node.text !== undefined) return decodeEntities(node.text);
  if (node.tag === "script" || node.tag === "style") return "";
  return node.children.map(textOf).join(" ");
}

function escapeHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const DROP_TAGS = new Set(["script", "style", "iframe", "object", "embed", "applet", "frame", "frameset", "input", "select", "textarea", "button", "keygen", "nav", "header", "footer", "aside", "svg", "canvas", "video", "audio", "map", "link", "meta", "base", "title", "noscript"]);
const JUNK_RE = /(^|[-_\s])(ad|ads|advert|sidebar|side-bar|menu|navbar|nav|footer|header|cookie|popup|modal|newsletter|social|share|sharing|related|breadcrumb|pagination|widget|promo|banner|signup|sign-up|login|subscribe|toolbar|topbar|bottombar)([-_\s]|$)/i;
const KEEP_ATTRS = new Set(["href", "src", "alt", "title", "colspan", "rowspan", "width", "height", "start", "type", "id"]);

// Serialize a sanitized subtree. `rewriteUrl(url, kind)` returns the
// in-site URL to use, or null to de-link/drop the attribute.
function serializeReader(node, rewriteUrl) {
  if (node.text !== undefined) return node.text;
  const tag = node.tag;
  if (DROP_TAGS.has(tag)) return "";
  if (tag === "form") return node.children.map((c) => serializeReader(c, rewriteUrl)).join("");
  const cls = `${node.attrs.class || ""} ${node.attrs.id || ""}`;
  if (tag !== "article" && tag !== "main" && JUNK_RE.test(cls) && textOf(node).length < 4000) return "";
  const attrs = [];
  for (const [k, v] of Object.entries(node.attrs)) {
    if (k.startsWith("on") || k === "style" || k === "class" || k === "srcdoc") continue;
    if (tag === "img" && (k === "src" || k === "data-src" || k === "data-lazy-src")) continue; // handled below
    if (tag === "a" && k === "href") continue;
    if (tag === "source" && k === "src") continue;
    if (!KEEP_ATTRS.has(k)) continue;
    attrs.push(`${k}="${escapeHtml(decodeEntities(v))}"`);
  }
  if (tag === "img") {
    const rawSrc = node.attrs.src || node.attrs["data-src"] || node.attrs["data-lazy-src"] || "";
    const src = rawSrc ? rewriteUrl(decodeEntities(rawSrc), "image") : null;
    if (!src) return "";
    attrs.push(`src="${escapeHtml(src)}"`, `loading="lazy"`);
    if (!node.attrs.alt) attrs.push(`alt=""`);
  }
  if (tag === "a") {
    const href = node.attrs.href ? rewriteUrl(decodeEntities(node.attrs.href), "link") : null;
    const inner = node.children.map((c) => serializeReader(c, rewriteUrl)).join("");
    if (!href) return inner; // de-linked: keep the text, never redirect out
    return `<a href="${escapeHtml(href)}">${inner}</a>`;
  }
  if (VOID_TAGS.has(tag)) return `<${tag}${attrs.length ? " " + attrs.join(" ") : ""}>`;
  const inner = node.children.map((c) => serializeReader(c, rewriteUrl)).join("");
  if (!inner.trim() && ["p", "div", "span", "li", "section"].includes(tag)) return "";
  return `<${tag}${attrs.length ? " " + attrs.join(" ") : ""}>${inner}</${tag}>`;
}

function findBestContent(root) {
  let body = null;
  const candidates = [];
  (function walk(node) {
    if (node.text !== undefined) return;
    if (node.tag === "body") body = node;
    if (["article", "main", "section", "div"].includes(node.tag)) candidates.push(node);
    node.children.forEach(walk);
  })(root);
  // Known content containers first (Drupal region-content, WordPress
  // entry-content, etc.) — largest text wins among them.
  const known = candidates.filter((c) => /(region-content|entry-content|post-content|article-content|main-content|content-area|node-content|field--name-body)/i.test(`${c.attrs.class || ""} ${c.attrs.id || ""}`));
  const knownBest = known
    .map((c) => ({ c, len: textOf(c).replace(/\s+/g, " ").trim().length }))
    .filter((x) => x.len > 400)
    .sort((a, b) => b.len - a.len)[0];
  if (knownBest) return knownBest.c;
  let best = null, bestScore = 0;
  for (const c of candidates) {
    const text = textOf(c).replace(/\s+/g, " ").trim();
    if (text.length < 400) continue;
    let linkText = 0, headings = 0;
    (function walk(n) {
      if (n.text !== undefined) return;
      if (n.tag === "a") linkText += textOf(n).length;
      if (/^h[1-4]$/.test(n.tag)) headings++;
      n.children.forEach(walk);
    })(c);
    const linkDensity = linkText / Math.max(1, text.length);
    const cls = `${c.attrs.class || ""} ${c.attrs.id || ""}`;
    let score = text.length * (1 - Math.min(0.9, linkDensity * 1.5)) + headings * 200;
    if (c.tag === "article" || c.tag === "main") score *= 1.4;
    if (/(entry|post|article|content|question|paper|main)/i.test(cls)) score *= 1.3;
    if (JUNK_RE.test(cls)) score *= 0.2;
    if (linkDensity > 0.5) score *= 0.3; // link lists are navigation, not the paper
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best || body || root;
}

const CHALLENGE_MARKERS = [
  "one moment, please", "just a moment...", "checking your browser",
  "attention required! | cloudflare", "please enable javascript and cookies",
  "verify you are human", "are you a robot", "bot verification",
  "ddos protection by", "please wait while we verify", "security check -",
];

function looksLikeChallenge(html) {
  if (html.length > 120_000) return false;
  const lower = html.toLowerCase();
  return CHALLENGE_MARKERS.some((m) => lower.includes(m));
}

/* ---------------- embedded PDF hunt ---------------- */

function findPdfCandidates(html, finalUrl, paper) {
  const found = new Map(); // href -> {url, linkText, order}
  let order = 0;
  const add = (rawHref, linkText = "") => {
    if (!rawHref) return;
    let href = decodeEntities(rawHref.trim()).replace(/\\\//g, "/");
    // Google Drive / Docs viewer links -> direct download form.
    const drive = href.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^"']*id=)([\w-]{10,})/);
    if (drive) href = `https://drive.google.com/uc?export=download&id=${drive[1]}`;
    let u;
    try { u = new URL(href, finalUrl); } catch { return; }
    if ((u.protocol !== "http:" && u.protocol !== "https:") || isPrivateHost(u.hostname) || u.username) return;
    const isPdf = /\.pdf($|[?#])/i.test(u.pathname) || /\.pdf($|[&#])/i.test(u.search) || u.hostname === "drive.google.com" || /\/(securefile|viewfile|getfile|downloadfile)\//i.test(u.pathname);
    if (!isPdf) return;
    if (!found.has(u.href)) found.set(u.href, { url: u, linkText, order: order++ });
    // PDF-viewer pages that carry the file in a query param
    // (e.g. Jagran Josh /free-pdf-page?file=2026/02/27/.../paper.pdf,
    // served for real at img.<host>/images/<file>).
    const fileParam = u.searchParams.get("file") || u.searchParams.get("pdf") || u.searchParams.get("url");
    if (fileParam && /\.pdf$/i.test(fileParam) && !/^https?:/i.test(fileParam)) {
      const clean = fileParam.replace(/^\/+/, "");
      for (const variant of [`https://img.${u.hostname.replace(/^www\./, "")}/images/${clean}`, `${u.origin}/images/${clean}`]) {
        try {
          const vu = new URL(variant);
          if (!isPrivateHost(vu.hostname) && !found.has(vu.href)) {
            found.set(vu.href, { url: vu, linkText: linkText || "Download PDF", order: order++ });
          }
        } catch { /* ignore */ }
      }
    }
  };
  // Anchors / embeds with link text.
  const anchorRe = /<(a|iframe|embed|object|link)\b[^>]*(?:href|src|data)\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)(?:<\/\1\s*>|$)/gi;
  let m;
  while ((m = anchorRe.exec(html))) {
    add(m[2] || m[3], (m[4] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
  }
  // Viewer-widget source attributes (e.g. StudiesToday PDFFlip
  // source="/securefile/<id>" serves the actual PDF).
  const sourceRe = /\bsource\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
  while ((m = sourceRe.exec(html))) add(m[1] || m[2], "View PDF");
  // PDF URLs buried in JSON/scripts (e.g. __NEXT_DATA__).
  const bareRe = /https?:\\?\/\\?\/[^"'\s<>\\]+\.pdf(?:\?[^"'\s<>\\]*)?/gi;
  while ((m = bareRe.exec(html))) add(m[0]);

  const titleTokens = new Set(
    `${paper.title || ""} ${paper.subject || ""}`.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2)
  );
  const wantMarking = /marking|answer key|solution/i.test(`${paper.title} ${paper.type}`);
  const scored = [...found.values()].map((c) => {
    const hay = `${c.url.pathname} ${c.linkText}`.toLowerCase();
    let score = 0;
    if (/download|sample paper|question paper|paper pdf|view pdf/.test(hay)) score += 3;
    if (c.linkText && /pdf|download/.test(c.linkText.toLowerCase())) score += 2;
    for (const t of titleTokens) if (hay.includes(t)) score += 1;
    if (paper.class && new RegExp(`class[-_ ]?${paper.class}\\b|[-_/]${paper.class}[-_/]`).test(hay)) score += 2;
    if (!wantMarking && /(-ms\b|marking|answer[-_ ]?key|solutions?)/.test(hay)) score -= 4;
    if (/syllabus|timetable|date[-_ ]?sheet|admit/.test(hay)) score -= 4;
    score -= c.order * 0.35;
    // Relevance gate: sites embed generic PDFs (formula handbooks,
    // e-book promos) on every page. Only extract a PDF that is plausibly
    // THIS paper: opaque viewer URLs (securefile/drive/product-sample)
    // are page-specific by construction; named files must share title /
    // subject tokens with the paper.
    const pathHay = c.url.pathname.toLowerCase();
    const tokenHits = [...titleTokens].filter((t) => pathHay.includes(t)).length;
    const genericPromo = /(handbook|formula|brochure|e-?book|ias-|upsc|neet|jee)/.test(pathHay) &&
      !/(handbook|formula|brochure|e-?book|ias|upsc|neet|jee)/.test(`${paper.title} ${paper.subject}`.toLowerCase());
    const opaqueViewer = /\/(securefile|getfile|downloadfile)\//.test(pathHay) ||
      c.url.hostname === "drive.google.com" || /\/sample\/sample_\d+\.pdf$/.test(pathHay);
    const linkTokenHits = [...titleTokens].filter((t) => c.linkText.toLowerCase().includes(t)).length;
    const eligible = !genericPromo && (opaqueViewer || tokenHits >= 2 ||
      (tokenHits >= 1 && /download|sample|question|paper/.test(pathHay)) || linkTokenHits >= 3);
    return { ...c, score, eligible };
  }).sort((a, b) => b.score - a.score);
  return scored;
}

/* ---------------- ZIP -> PDF extraction ---------------- */

function extractPdfFromZip(buffer) {
  // Locate End Of Central Directory.
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65536); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd === -1) return null;
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries = [];
  for (let n = 0; n < count && offset + 46 <= buffer.length; n++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compSize = buffer.readUInt32LE(offset + 20);
    const rawSize = buffer.readUInt32LE(offset + 24);
    const nameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString("utf8");
    entries.push({ name, method, compSize, rawSize, localOffset });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  const pdfs = entries
    .filter((e) => /\.pdf$/i.test(e.name) && e.rawSize > 0 && e.rawSize <= MAX_PDF_BYTES)
    .sort((a, b) => b.rawSize - a.rawSize);
  for (const entry of pdfs) {
    try {
      const lo = entry.localOffset;
      if (buffer.readUInt32LE(lo) !== 0x04034b50) continue;
      const nameLen = buffer.readUInt16LE(lo + 26);
      const extraLen = buffer.readUInt16LE(lo + 28);
      const dataStart = lo + 30 + nameLen + extraLen;
      const comp = buffer.subarray(dataStart, dataStart + entry.compSize);
      const raw = entry.method === 0 ? Buffer.from(comp)
        : entry.method === 8 ? inflateRawSync(comp, { maxOutputLength: MAX_PDF_BYTES })
        : null;
      if (raw && raw.subarray(0, 5).toString("latin1") === "%PDF-") {
        return { pdf: raw, entryName: entry.name, totalPdfs: pdfs.length };
      }
    } catch { /* try next entry */ }
  }
  return null;
}

/* ---------------- disk cache + asset registry ---------------- */

const sha256 = (s) => createHash("sha256").update(s).digest("hex");

function createCache(cacheDir) {
  mkdirSync(path.join(cacheDir, "assets"), { recursive: true });
  const pathsFor = (key) => ({ body: path.join(cacheDir, `${key}.bin`), meta: path.join(cacheDir, `${key}.json`) });

  function read(url) {
    const key = sha256(url);
    const { body, meta } = pathsFor(key);
    try {
      const m = JSON.parse(readFileSync(meta, "utf8"));
      if (m.url !== url || m.v !== CACHE_VERSION) return null;
      const st = statSync(body);
      if (st.size !== m.bytes) return null;
      const now = new Date();
      try { utimesSync(body, now, now); utimesSync(meta, now, now); } catch { /* best-effort LRU touch */ }
      return { key, meta: m, bodyPath: body };
    } catch { return null; }
  }

  function write(url, meta, buffer) {
    const key = sha256(url);
    const { body, meta: metaPath } = pathsFor(key);
    const tmp = `${body}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    writeFileSync(tmp, buffer);
    renameSync(tmp, body);
    const full = { ...meta, v: CACHE_VERSION, url, bytes: buffer.length, fetchedAt: new Date().toISOString() };
    writeFileSync(metaPath, JSON.stringify(full));
    evict(key);
    return { key, meta: full, bodyPath: body };
  }

  function evict(keepKey) {
    try {
      const entries = [];
      for (const dir of [cacheDir, path.join(cacheDir, "assets")]) {
        for (const f of readdirSync(dir).filter((x) => x.endsWith(".bin"))) {
          const st = statSync(path.join(dir, f));
          entries.push({ dir, key: f.slice(0, -4), size: st.size, mtimeMs: st.mtimeMs });
        }
      }
      entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
      let total = entries.reduce((s, e) => s + e.size, 0);
      for (const e of entries) {
        if (total <= MAX_CACHE_BYTES) break;
        if (e.key === keepKey) continue;
        try { unlinkSync(path.join(e.dir, `${e.key}.bin`)); } catch { /* ignore */ }
        // Asset registry .json files are kept (they are the allowlist);
        // only the cached body is evicted. Paper meta goes with its body.
        if (e.dir === cacheDir) try { unlinkSync(path.join(e.dir, `${e.key}.json`)); } catch { /* ignore */ }
        total -= e.size;
      }
    } catch { /* best-effort */ }
  }

  // Asset registry: an asset URL becomes fetchable only after a fetched
  // allowlisted paper page referenced it.
  function registerAsset(assetUrl, fromPaperUrl) {
    const id = sha256(assetUrl);
    const regPath = path.join(cacheDir, "assets", `${id}.json`);
    if (!existsSync(regPath)) {
      try { writeFileSync(regPath, JSON.stringify({ url: assetUrl, from: fromPaperUrl, registeredAt: new Date().toISOString() })); } catch { /* ignore */ }
    }
    return `/api/papers/asset?id=${id}`;
  }

  function lookupAsset(id) {
    if (!/^[0-9a-f]{64}$/.test(id || "")) return null;
    try {
      const reg = JSON.parse(readFileSync(path.join(cacheDir, "assets", `${id}.json`), "utf8"));
      const parsed = parseHttpUrl(reg.url);
      if (!parsed || isPrivateHost(parsed.hostname)) return null;
      return { id, url: reg.url, parsed, bodyPath: path.join(cacheDir, "assets", `${id}.bin`), metaPath: path.join(cacheDir, "assets", `${id}.meta.json`) };
    } catch { return null; }
  }

  return { read, write, registerAsset, lookupAsset };
}

const HTML_CSP = [
  "sandbox", "default-src 'none'",
  "img-src 'self' data: blob:", "style-src 'unsafe-inline'",
  "font-src 'self' data:", "media-src 'self' data: blob:",
  "connect-src 'none'", "frame-src 'none'", "form-action 'none'", "base-uri 'none'",
].join("; ");

function readerDocument(paper, innerHtml, archivedSnapshot = null) {
  const metaBits = [
    paper.class ? `Class ${paper.class}` : "",
    paper.subject || "",
    paper.year ? `Session ${paper.year}` : "",
    paper.type || "",
  ].filter(Boolean).join(" · ");
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(paper.title || "Sample paper")}</title>
<style>
  body{font-family:Georgia,'Times New Roman',serif;color:#1c1917;background:#fffdf7;margin:0;line-height:1.65}
  .ss-banner{font-family:system-ui,sans-serif;background:#fff7e6;border-bottom:2px solid #f59e0b;padding:14px 20px}
  .ss-banner h1{font-size:20px;margin:0 0 4px;line-height:1.3}
  .ss-banner p{margin:0;font-size:13px;color:#57534e}
  .ss-body{max-width:820px;margin:0 auto;padding:20px}
  .ss-body img{max-width:100%;height:auto}
  .ss-body table{border-collapse:collapse;max-width:100%;display:block;overflow-x:auto}
  .ss-body td,.ss-body th{border:1px solid #d6d3d1;padding:6px 10px;vertical-align:top}
  .ss-body a{color:#b45309}
  .ss-body pre{white-space:pre-wrap;word-break:break-word;background:#f5f5f4;padding:12px}
</style></head><body>
<header class="ss-banner"><h1>${escapeHtml(paper.title || "Sample paper")}</h1>
<p>${escapeHtml(metaBits)}${metaBits ? " · " : ""}Source: ${escapeHtml(paper.source || "External source")}${archivedSnapshot ? ` · Archived copy (${escapeHtml(archivedSnapshot)})` : ""} · Reading inside The Success Squad</p></header>
<main class="ss-body">${innerHtml}</main>
</body></html>`;
}

function safeFilename(title, ext) {
  const base = String(title || "sample-paper").replace(/[^\w\- ]+/g, " ").trim().replace(/\s+/g, "-").slice(0, 80) || "sample-paper";
  return `${base}.${ext}`;
}

/* ---------------- route registration ---------------- */

export function registerPaperViewer(app, { loadPapers, appDir, papersIndexDir, cacheDir }) {
  const allowlist = createAllowlist(loadPapers, [papersIndexDir, path.join(appDir, "data", "papers-seed.json")]);
  const cache = createCache(cacheDir || path.join(appDir, ".paper-cache"));
  const inflight = new Map();

  function lookup(rawUrl) {
    if (!rawUrl || typeof rawUrl !== "string") throw new ViewError(400, "missing_url", "Pass ?url=<paper url from /api/papers>.");
    const parsed = parseHttpUrl(rawUrl);
    if (!parsed) throw new ViewError(403, "not_allowlisted", "Only http/https paper URLs from the index can be viewed.");
    if (isPrivateHost(parsed.hostname)) throw new ViewError(403, "not_allowlisted", "That host cannot be viewed through the proxy.");
    const paper = allowlist.get().map.get(rawUrl);
    if (!paper) throw new ViewError(403, "not_allowlisted", "This URL is not in the papers index, so the viewer will not fetch it.");
    return { paper, parsed };
  }

  app.get("/api/papers/view/meta", (req, res) => {
    try {
      const { paper } = lookup(req.query.url);
      res.json({
        allowed: true, kind: guessKind(paper.url), source: paper.source, title: paper.title,
        class: paper.class ?? null, subject: paper.subject || "", year: paper.year || "",
        type: paper.type || "", url: paper.url,
      });
    } catch (err) {
      if (err instanceof ViewError && err.code === "not_allowlisted") {
        return res.json({ allowed: false, kind: "unknown", source: null, title: null });
      }
      res.status(err.status || 500).json({ allowed: false, error: err.message, code: err.code || "error" });
    }
  });

  // Build the reader for an HTML page: extract content, rewrite assets
  // and links to in-site URLs.
  function buildReader(html, finalUrl, paper) {
    const root = parseHtml(html);
    const content = findBestContent(root);
    let assetCount = 0;
    const rewriteUrl = (raw, kind) => {
      if (!raw || raw.startsWith("#")) return kind === "link" ? raw : null;
      if (raw.startsWith("data:image/")) return kind === "image" ? raw : null;
      let u;
      try { u = new URL(raw, finalUrl); } catch { return null; }
      if ((u.protocol !== "http:" && u.protocol !== "https:") || isPrivateHost(u.hostname) || u.username) return null;
      if (kind === "link" && allowlist.get().map.has(u.href)) {
        return `/api/papers/view?url=${encodeURIComponent(u.href)}`;
      }
      const isPdfLink = /\.pdf($|[?#])/i.test(u.pathname) || /\.pdf($|[&#])/i.test(u.search);
      if (kind === "image" || isPdfLink) {
        if (assetCount >= MAX_ASSETS_PER_PAGE) return null;
        assetCount++;
        return cache.registerAsset(u.href, paper.url);
      }
      return null; // external page link: de-link, student stays in-site
    };
    let inner = serializeReader(content, rewriteUrl);
    const serializedLen = (htmlStr) => decodeEntities(htmlStr.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().length;
    let textLen = serializedLen(inner);
    if (textLen < 600) {
      // Extraction found too little (JS-heavy page): fall back to the
      // whole sanitized body before giving up.
      let body = root;
      (function walk(n) { if (n.tag === "body") body = n; (n.children || []).forEach(walk); })(root);
      const bodyInner = serializeReader(body, rewriteUrl);
      const bodyLen = serializedLen(bodyInner);
      if (bodyLen > textLen) { inner = bodyInner; textLen = bodyLen; }
    }
    return { inner, textLen };
  }

  async function tryExtractedPdf(candidates, paper, signal) {
    // A page linking many PDFs is a listing/index page: the reader (with
    // in-site PDF links) is the honest view, not an arbitrary first PDF.
    const distinct = new Set(candidates.map((c) => c.url.pathname.split("/").pop().toLowerCase()));
    if (!candidates.length || distinct.size > 6) return null;
    for (const cand of candidates.filter((c) => c.eligible).slice(0, 3)) {
      try {
        const { res, finalUrl } = await fetchUpstream(cand.url, { signal, accept: ACCEPT.pdf, allowCrossDomain: true });
        const buffer = await readBodyCapped(res, MAX_PDF_BYTES, signal);
        if (buffer.subarray(0, 5).toString("latin1") === "%PDF-") {
          return { buffer, extractedFrom: cand.url.href, finalUrl: finalUrl.href };
        }
        const extracted = buffer.subarray(0, 4).toString("latin1") === "PK\x03\x04" ? extractPdfFromZip(buffer) : null;
        if (extracted) return { buffer: extracted.pdf, extractedFrom: cand.url.href, finalUrl: finalUrl.href };
      } catch { /* try next candidate, then reader */ }
    }
    return null;
  }

  async function fetchAndCachePrimary(paper, parsed, archivedSnapshot = null) {
    const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
    const expected = guessKind(paper.url);
    const accept = expected === "pdf" ? ACCEPT.pdf : expected === "zip" ? ACCEPT.zip : ACCEPT.html;
    // Archived fallback fetches the Wayback snapshot of the exact
    // allowlisted URL; content still resolves against the original URL.
    const fetchTarget = archivedSnapshot
      ? new URL(`https://web.archive.org/web/${archivedSnapshot}id_/${paper.url}`)
      : parsed;
    const fetched = await fetchUpstream(fetchTarget, { signal, accept, allowCrossDomain: Boolean(archivedSnapshot) });
    const upstream = fetched.res;
    const finalUrl = archivedSnapshot ? parsed : fetched.finalUrl;
    const upstreamType = (upstream.headers.get("content-type") || "").toLowerCase();
    const cap = expected === "html" || expected === "xml" ? MAX_HTML_BYTES : MAX_PDF_BYTES;
    const buffer = await readBodyCapped(upstream, cap, signal);
    const isPdfMagic = buffer.length >= 5 && buffer.subarray(0, 5).toString("latin1") === "%PDF-";
    const isZipMagic = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;

    if (isPdfMagic) {
      return cache.write(paper.url, { kind: "pdf", paperKind: "pdf", contentType: "application/pdf", finalUrl: finalUrl.href }, buffer);
    }
    if (isZipMagic || expected === "zip") {
      const extracted = extractPdfFromZip(buffer);
      if (extracted) {
        return cache.write(paper.url, {
          kind: "pdf", paperKind: "pdf", contentType: "application/pdf", finalUrl: finalUrl.href,
          zipEntry: extracted.entryName, zipPdfCount: extracted.totalPdfs,
        }, extracted.pdf);
      }
      throw new ViewError(502, "unsupported_content", "This paper is a ZIP archive with no readable PDF inside.");
    }
    if (expected === "pdf") {
      throw new ViewError(502, "unexpected_content", "The source did not return the PDF for this paper (it may have moved or be blocking downloads).", { upstreamContentType: upstreamType || null });
    }

    // HTML / XML from here.
    const charset = upstreamType.match(/charset=([\w-]+)/)?.[1] || "utf-8";
    let text;
    try { text = new TextDecoder(charset).decode(buffer); } catch { text = buffer.toString("utf8"); }

    if (expected === "xml" || upstreamType.includes("xml")) {
      const locs = [...text.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => decodeEntities(m[1]));
      const items = locs.slice(0, 500).map((loc) => {
        const inSite = allowlist.get().map.has(loc)
          ? `<a href="/api/papers/view?url=${encodeURIComponent(loc)}">${escapeHtml(loc)}</a>`
          : escapeHtml(loc);
        return `<li>${inSite}</li>`;
      }).join("");
      const doc = readerDocument(paper, `<p>This source entry is an index of paper pages:</p><ul>${items}</ul>`);
      return cache.write(paper.url, { kind: "reader", paperKind: "reader", contentType: "text/html; charset=utf-8", finalUrl: finalUrl.href }, Buffer.from(doc, "utf8"));
    }

    if (!upstreamType.includes("text/html") && !upstreamType.includes("application/xhtml") && expected !== "html") {
      throw new ViewError(502, "unsupported_content", `The source returned ${upstreamType || "an unknown content type"}, which the viewer cannot display.`, { upstreamContentType: upstreamType || null });
    }
    if (looksLikeChallenge(text)) {
      throw new ViewError(502, "upstream_blocked", "The source site is showing a bot-check page instead of this paper right now. Try again in a few minutes.");
    }

    const candidates = findPdfCandidates(text, finalUrl, paper);
    let extracted = await tryExtractedPdf(candidates, paper, signal);
    if (!extracted) {
      // Second hop: some sources link to a PDF *viewer page* instead of
      // the PDF itself (e.g. StudiesToday /node/<id>/viewfile.html,
      // whose flipbook source is the real PDF). Follow same-domain
      // viewer links referenced by the allowlisted page and hunt again.
      const viewerLinks = [...new Set(
        [...text.matchAll(/href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)]
          .map((mm) => mm[1] || mm[2])
          .filter((h) => h && /(viewfile|view-pdf|pdf-view|viewpdf|flipbook)/i.test(h))
      )].slice(0, 3);
      for (const href of viewerLinks) {
        try {
          const viewerUrl = new URL(decodeEntities(href), finalUrl);
          if (!redirectAllowed(finalUrl, viewerUrl)) continue;
          const { res: vRes, finalUrl: vFinal } = await fetchUpstream(viewerUrl, { signal, accept: ACCEPT.html });
          const vBuf = await readBodyCapped(vRes, MAX_HTML_BYTES, signal);
          const vText = vBuf.toString("utf8");
          if (looksLikeChallenge(vText)) continue;
          extracted = await tryExtractedPdf(findPdfCandidates(vText, vFinal, paper), paper, signal);
          if (extracted) break;
        } catch { /* fall through to reader */ }
      }
    }
    if (extracted) {
      return cache.write(paper.url, {
        kind: "pdf", paperKind: "pdf-extracted", contentType: "application/pdf",
        finalUrl: finalUrl.href, extractedFrom: extracted.extractedFrom, pdfCandidates: candidates.length,
        ...(archivedSnapshot ? { archivedSnapshot } : {}),
      }, extracted.buffer);
    }

    const { inner, textLen } = buildReader(text, finalUrl, paper);
    if (textLen < 100) {
      throw new ViewError(502, "upstream_blocked", "The source page did not contain readable paper text (it may need JavaScript or a login).");
    }
    const doc = readerDocument(paper, inner, archivedSnapshot);
    return cache.write(paper.url, {
      kind: "reader", paperKind: "reader", contentType: "text/html; charset=utf-8",
      finalUrl: finalUrl.href, pdfCandidates: candidates.length, readerTextChars: textLen,
      ...(archivedSnapshot ? { archivedSnapshot } : {}),
    }, Buffer.from(doc, "utf8"));
  }

  // If the source bot-blocks our server (e.g. Imunify360 on LearnCBSE /
  // CBSETuts from some IPs), fall back to the Wayback Machine snapshot of
  // the exact allowlisted URL so the paper still reads in-site. The
  // reader banner labels it an archived copy. One attempt, then the
  // original error stands.
  async function fetchAndCache(paper, parsed) {
    try {
      return await fetchAndCachePrimary(paper, parsed);
    } catch (err) {
      const blocked = err instanceof ViewError &&
        (err.code === "upstream_blocked" || (err.code === "upstream_error" && [403, 415, 429].includes(err.extra?.upstreamStatus)));
      if (!blocked || guessKind(paper.url) !== "html") throw err;
      try {
        const doFetch = await getFetchImpl();
        const avail = await doFetch(`https://archive.org/wayback/available?url=${encodeURIComponent(paper.url)}`, {
          signal: AbortSignal.timeout(10_000),
          headers: { "user-agent": USER_AGENT, accept: "application/json" },
        });
        const data = await avail.json();
        const snap = data?.archived_snapshots?.closest;
        if (!snap?.available || !/^\d{14}$/.test(snap.timestamp || "")) throw err;
        return await fetchAndCachePrimary(paper, parsed, snap.timestamp);
      } catch (fallbackErr) {
        if (fallbackErr === err) throw err;
        throw err; // report the source block, not the archive failure
      }
    }
  }

  app.get("/api/papers/view", async (req, res) => {
    let paper, parsed;
    try { ({ paper, parsed } = lookup(req.query.url)); }
    catch (err) { return res.status(err.status || 500).json({ error: err.message, code: err.code || "error" }); }

    try {
      let entry = cache.read(paper.url);
      const cacheStatus = entry ? "hit" : "miss";
      if (!entry) {
        if (!inflight.has(paper.url)) {
          inflight.set(paper.url, fetchAndCache(paper, parsed).finally(() => inflight.delete(paper.url)));
        }
        entry = await inflight.get(paper.url);
      }
      const { meta, bodyPath, key } = entry;
      const buffer = readFileSync(bodyPath);
      const download = req.query.download === "1" || req.query.download === "true";
      const ext = meta.kind === "pdf" ? "pdf" : "html";

      res.setHeader("X-Paper-Cache", cacheStatus);
      res.setHeader("X-Paper-Kind", meta.paperKind || meta.kind);
      res.setHeader("X-Paper-Source", paper.source || "");
      if (meta.archivedSnapshot) res.setHeader("X-Paper-Archived", meta.archivedSnapshot);
      res.setHeader("X-Paper-Title", encodeURIComponent(paper.title || ""));
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=86400");
      res.setHeader("ETag", `"${key}"`);
      res.setHeader("Content-Type", meta.contentType);
      res.setHeader("Content-Disposition", `${download ? "attachment" : "inline"}; filename="${safeFilename(paper.title, ext)}"`);
      if (meta.kind === "reader") res.setHeader("Content-Security-Policy", HTML_CSP);
      if (req.headers["if-none-match"] === `"${key}"`) return res.status(304).end();

      const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/);
      if (range && meta.kind === "pdf" && (range[1] || range[2])) {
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
    } catch (err) {
      if (res.headersSent) return res.end();
      return res.status(err instanceof ViewError ? err.status : 500).json({
        error: err.message || "Could not load this paper.",
        code: err.code || "error",
        ...(err.extra || {}),
        source: paper.source, title: paper.title, url: paper.url,
      });
    }
  });

  /* ---- asset proxy: only assets registered by a paper fetch ---- */
  app.get("/api/papers/asset", async (req, res) => {
    const asset = cache.lookupAsset(req.query.id);
    if (!asset) return res.status(403).json({ error: "This asset was not referenced by an indexed paper.", code: "not_allowlisted" });
    try {
      let meta = null, buffer = null, cacheStatus = "miss";
      try {
        meta = JSON.parse(readFileSync(asset.metaPath, "utf8"));
        buffer = readFileSync(asset.bodyPath);
        if (buffer.length !== meta.bytes) { meta = null; buffer = null; }
        else cacheStatus = "hit";
      } catch { /* miss */ }

      if (!buffer) {
        const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
        const { res: upstream } = await fetchUpstream(asset.parsed, { signal, accept: ACCEPT.asset, allowCrossDomain: true });
        const ct = (upstream.headers.get("content-type") || "").toLowerCase();
        const isCss = ct.includes("text/css") || /\.css($|[?#])/i.test(asset.parsed.pathname);
        buffer = await readBodyCapped(upstream, isCss ? MAX_CSS_BYTES : asset.parsed.pathname.toLowerCase().endsWith(".pdf") ? MAX_PDF_BYTES : MAX_ASSET_BYTES, signal);
        const isPdf = buffer.subarray(0, 5).toString("latin1") === "%PDF-";
        let contentType = null;
        if (isPdf) contentType = "application/pdf";
        else if (isCss) contentType = "text/css; charset=utf-8";
        else if (/^image\/(png|jpeg|gif|webp|avif|svg\+xml|x-icon|bmp)/.test(ct)) contentType = ct.split(";")[0];
        else if (/^font\/|application\/(font|vnd\.ms-fontobject|x-font)/.test(ct)) contentType = ct.split(";")[0];
        else if (ct.includes("application/octet-stream") && /\.(png|jpe?g|gif|webp|svg|ico|woff2?|ttf|otf)$/i.test(asset.parsed.pathname)) {
          contentType = "application/octet-stream";
        }
        if (!contentType) {
          throw new ViewError(502, "unsupported_content", `Asset type ${ct || "unknown"} is not proxied.`);
        }
        if (isCss) {
          // Rewrite url(...) / @import targets through the registry too.
          let css = buffer.toString("utf8");
          css = css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, q, raw) => {
            if (/^(data:|#)/i.test(raw)) return whole;
            try {
              const u = new URL(decodeEntities(raw.trim()), asset.parsed);
              if ((u.protocol !== "http:" && u.protocol !== "https:") || isPrivateHost(u.hostname)) return "url(about:blank)";
              return `url("${cache.registerAsset(u.href, asset.url)}")`;
            } catch { return "url(about:blank)"; }
          });
          buffer = Buffer.from(css, "utf8");
        }
        meta = { contentType, bytes: buffer.length, fetchedAt: new Date().toISOString() };
        const tmp = `${asset.bodyPath}.tmp-${process.pid}-${Date.now()}`;
        writeFileSync(tmp, buffer);
        renameSync(tmp, asset.bodyPath);
        writeFileSync(asset.metaPath, JSON.stringify(meta));
      }

      res.setHeader("X-Paper-Cache", cacheStatus);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, max-age=86400");
      res.setHeader("Content-Type", meta.contentType);
      res.setHeader("Content-Length", buffer.length);
      if (meta.contentType === "application/pdf") {
        res.setHeader("Content-Disposition", `inline; filename="${safeFilename(path.basename(asset.parsed.pathname, ".pdf"), "pdf")}"`);
      }
      if (meta.contentType.includes("svg")) res.setHeader("Content-Security-Policy", "sandbox");
      return res.end(buffer);
    } catch (err) {
      if (res.headersSent) return res.end();
      return res.status(err instanceof ViewError ? err.status : 500).json({ error: err.message, code: err.code || "error" });
    }
  });
}
