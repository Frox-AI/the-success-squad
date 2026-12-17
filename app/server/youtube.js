// The Success Squad — YouTube channel integration (NO API key).
//
// How it works, honestly:
//  - Admin pastes a channel URL/handle; we fetch the public channel page
//    server-side and extract the channelId (UC...) from canonical/og/meta
//    tags. Saved to settings.json {channelUrl, channelId, channelTitle,
//    channelAvatar} (other settings keys are preserved).
//  - Videos come from YouTube's public RSS feed
//    https://www.youtube.com/feeds/videos.xml?channel_id=<id>
//    which only ever contains the ~15 most recent uploads. That is a hard
//    limit of the no-API-key route; there is no pagination. Cached 15 min
//    (memory + youtube-cache.json on disk; stale cache is served with a
//    warning if YouTube is unreachable).
//  - Live detection is best-effort: fetch /channel/<id>/live; YouTube
//    redirects to /watch?v=... only when the channel is actually live, and
//    we additionally require isLiveNow markers in the watch page. If we are
//    not sure, isLive:false — never faked. Cached 2 min.
//
// Self-contained: works whether or not the coordinator passes helpers.
// helpers = { requireAuth, requireRole, readStore, writeStore } (all
// optional). If helpers.requireAuth is given it is used; role checks are
// always done here (user.role, else ADMIN_EMAILS / TEACHER_EMAILS env,
// else "student") so they work regardless of integration order. Stores
// are read/written directly in DATA_DIR (env) or ../data, matching
// server/index.js stateDir resolution. JWT verify is HS256-compatible
// with index.js (same secret resolution: AUTH_SECRET env, else
// <stateDir>/.auth-secret).
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";

const root = path.dirname(fileURLToPath(import.meta.url));
const stateDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(root, "..", "data");
mkdirSync(stateDir, { recursive: true });

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

/* ---------------- stores (own read/write, atomic replace) -------------- */
function readStore(name, fallback) {
  try {
    return JSON.parse(readFileSync(path.join(stateDir, name), "utf8"));
  } catch {
    return fallback;
  }
}
function writeStore(name, value) {
  const p = path.join(stateDir, name);
  const tmp = `${p}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(value, null, 1));
  renameSync(tmp, p);
}

/* ---------------- auth fallback (compatible with index.js) ------------- */
let cachedSecret = null;
function authSecret() {
  if (cachedSecret) return cachedSecret;
  if (process.env.AUTH_SECRET) {
    if (process.env.AUTH_SECRET.length < 32) {
      throw new Error("AUTH_SECRET must be at least 32 characters.");
    }
    cachedSecret = process.env.AUTH_SECRET;
    return cachedSecret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET env var is required in production.");
  }
  const secretPath = path.join(stateDir, ".auth-secret");
  try {
    const existing = readFileSync(secretPath, "utf8").trim();
    if (existing.length >= 32) return (cachedSecret = existing);
  } catch { /* generate below */ }
  const secret = randomBytes(32).toString("hex");
  writeFileSync(secretPath, secret + "\n", { mode: 0o600 });
  return (cachedSecret = secret);
}
function verifyToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = createHmac("sha256", authSecret()).update(`${header}.${payload}`).digest();
  let given;
  try { given = Buffer.from(sig, "base64url"); } catch { return null; }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let claims;
  try {
    if (JSON.parse(Buffer.from(header, "base64url").toString("utf8")).alg !== "HS256") return null;
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch { return null; }
  const now = Math.floor(Date.now() / 1000);
  if (!claims.sub || !claims.exp || claims.exp <= now) return null;
  return claims;
}
function ownRequireAuth(req, res, next) {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  let claims = null;
  try { claims = match ? verifyToken(match[1]) : null; } catch { claims = null; }
  const users = readStore("users.json", []);
  const user = claims && Array.isArray(users) ? users.find((u) => u.id === claims.sub) : null;
  if (!user) return res.status(401).json({ error: "Sign in required." });
  req.user = user;
  req.tokenClaims = claims;
  next();
}
const envEmails = (name) =>
  String(process.env[name] || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
function roleOf(user) {
  if (!user) return "student";
  if (["admin", "teacher", "student"].includes(user.role)) return user.role;
  const email = String(user.email || "").toLowerCase();
  if (email && envEmails("ADMIN_EMAILS").includes(email)) return "admin";
  if (email && envEmails("TEACHER_EMAILS").includes(email)) return "teacher";
  return "student";
}
const RANK = { student: 0, teacher: 1, admin: 2 };
function requireRole(minRole) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Sign in required." });
    if (RANK[roleOf(req.user)] < RANK[minRole]) {
      return res.status(403).json({ error: `This needs a ${minRole} account.` });
    }
    next();
  };
}

/* ---------------- fetch (proxy-aware, like index.js book viewer) ------- */
let fetchPromise = null;
function getFetch() {
  if (!fetchPromise) {
    fetchPromise = (async () => {
      const proxySet = process.env.https_proxy || process.env.HTTPS_PROXY ||
        process.env.http_proxy || process.env.HTTP_PROXY;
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
  return fetchPromise;
}
async function fetchText(url, opts = {}) {
  try {
    return await fetchTextOnce(url, opts);
  } catch (err) {
    // One retry: first request through a cold egress proxy can time out.
    if (err?.name === "TimeoutError" || err?.name === "AbortError" || err instanceof TypeError) {
      return fetchTextOnce(url, opts);
    }
    throw err;
  }
}
async function fetchTextOnce(url, { timeoutMs = 20000, maxBytes = 6 * 1024 * 1024 } = {}) {
  const doFetch = await getFetch();
  const res = await doFetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
    headers: {
      "user-agent": UA,
      "accept-language": "en-US,en;q=0.9",
      accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      cookie: "CONSENT=YES+cb.20240101-00-p0.en+FX+1; SOCS=CAI",
    },
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return {
    status: res.status,
    ok: res.ok,
    finalUrl: res.url || url,
    text: buf.subarray(0, maxBytes).toString("utf8"),
  };
}

/* ---------------- settings --------------------------------------------- */
function channelSettings() {
  const s = readStore("settings.json", {}) || {};
  const nested = (s.youtube && typeof s.youtube === "object") ? s.youtube : {};
  return {
    settings: s,
    channelUrl: s.channelUrl || nested.channelUrl || "",
    channelId: s.channelId || nested.channelId || "",
    channelTitle: s.channelTitle || nested.channelTitle || "",
    channelAvatar: s.channelAvatar || nested.channelAvatar || "",
  };
}
function saveChannel({ channelUrl, channelId, channelTitle, channelAvatar }) {
  const s = readStore("settings.json", {}) || {};
  s.channelUrl = channelUrl || "";
  s.channelId = channelId || "";
  s.channelTitle = channelTitle || "";
  s.channelAvatar = channelAvatar || "";
  if (s.youtube && typeof s.youtube === "object") {
    s.youtube = { ...s.youtube, channelUrl: s.channelUrl, channelId: s.channelId,
      channelTitle: s.channelTitle, channelAvatar: s.channelAvatar };
  }
  writeStore("settings.json", s);
  return s;
}

/* ---------------- channel URL parsing / resolution --------------------- */
const CHANNEL_ID_RE = /^UC[A-Za-z0-9_-]{22}$/;
function parseChannelInput(raw) {
  const input = String(raw || "").trim();
  if (!input) return { error: "Paste your YouTube channel URL or @handle." };
  if (CHANNEL_ID_RE.test(input)) {
    return { kind: "id", channelId: input, url: `https://www.youtube.com/channel/${input}` };
  }
  if (/^@[A-Za-z0-9._-]{3,}$/.test(input)) {
    return { kind: "handle", url: `https://www.youtube.com/${input}` };
  }
  let u;
  try { u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`); }
  catch { return { error: "That does not look like a YouTube channel URL or @handle." }; }
  const host = u.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  if (host !== "youtube.com") {
    return { error: "Only youtube.com channel URLs (or an @handle / UC… channel ID) are accepted." };
  }
  const seg = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (seg.length >= 1 && seg[0].startsWith("@")) {
    return { kind: "handle", url: `https://www.youtube.com/${seg[0]}` };
  }
  if (seg[0] === "channel" && seg[1]) {
    if (!CHANNEL_ID_RE.test(seg[1])) return { error: "That /channel/ ID does not look like a valid UC… channel ID." };
    return { kind: "id", channelId: seg[1], url: `https://www.youtube.com/channel/${seg[1]}` };
  }
  if ((seg[0] === "c" || seg[0] === "user") && seg[1]) {
    return { kind: seg[0], url: `https://www.youtube.com/${seg[0]}/${encodeURIComponent(seg[1])}` };
  }
  return { error: "Use a channel URL like youtube.com/@YourHandle or youtube.com/channel/UC…, not a video link." };
}

const decodeEntities = (s) => String(s || "")
  .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function extractChannel(html) {
  const idPatterns = [
    /<meta[^>]+itemprop=["']channelId["'][^>]+content=["'](UC[A-Za-z0-9_-]{22})["']/i,
    /<link[^>]+rel=["']canonical["'][^>]+href=["'][^"']*\/channel\/(UC[A-Za-z0-9_-]{22})/i,
    /<meta[^>]+property=["']og:url["'][^>]+content=["'][^"']*\/channel\/(UC[A-Za-z0-9_-]{22})/i,
    /feeds\/videos\.xml\?channel_id=(UC[A-Za-z0-9_-]{22})/,
    /"externalId"\s*:\s*"(UC[A-Za-z0-9_-]{22})"/,
    /"channelId"\s*:\s*"(UC[A-Za-z0-9_-]{22})"/,
  ];
  let channelId = "";
  for (const re of idPatterns) {
    const m = re.exec(html);
    if (m) { channelId = m[1]; break; }
  }
  const meta = (prop) => {
    const m = new RegExp(
      `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, "i").exec(html) ||
      new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, "i").exec(html);
    return m ? decodeEntities(m[1]).trim() : "";
  };
  let title = meta("og:title");
  if (!title) {
    const m = /<title>([^<]+)<\/title>/i.exec(html);
    if (m) title = decodeEntities(m[1]).replace(/\s*-\s*YouTube\s*$/i, "").trim();
  }
  const avatar = meta("og:image");
  return { channelId, channelTitle: title, channelAvatar: avatar };
}

/* ---------------- RSS videos ------------------------------------------- */
function parseRss(xml) {
  const videos = [];
  for (const entry of xml.match(/<entry>[\s\S]*?<\/entry>/g) || []) {
    const pick = (re) => { const m = re.exec(entry); return m ? decodeEntities(m[1]).trim() : ""; };
    const videoId = pick(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    if (!videoId) continue;
    const description = pick(/<media:description>([\s\S]*?)<\/media:description>/);
    const views = pick(/<media:statistics[^>]+views=["'](\d+)["']/);
    videos.push({
      videoId,
      title: pick(/<title>([\s\S]*?)<\/title>/),
      published: pick(/<published>([^<]+)<\/published>/),
      updated: pick(/<updated>([^<]+)<\/updated>/),
      thumbnail: pick(/<media:thumbnail[^>]+url=["']([^"']+)["']/) ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      description: description.slice(0, 300),
      url: pick(/<link[^>]+rel=["']alternate["'][^>]+href=["']([^"']+)["']/) ||
        `https://www.youtube.com/watch?v=${videoId}`,
      views: views ? Number(views) : null,
    });
  }
  return videos;
}

const VIDEOS_TTL_MS = 15 * 60 * 1000;
let videosMemCache = null; // {channelId, fetchedAt, videos}
async function getVideos(channelId, { force = false } = {}) {
  const now = Date.now();
  if (!force && videosMemCache?.channelId === channelId &&
      now - videosMemCache.fetchedAt < VIDEOS_TTL_MS) {
    return { ...videosMemCache, cacheHit: true };
  }
  if (!force) {
    const file = readStore("youtube-cache.json", null);
    if (file?.channelId === channelId && Array.isArray(file.videos) &&
        now - file.fetchedAt < VIDEOS_TTL_MS) {
      videosMemCache = file;
      return { ...file, cacheHit: true };
    }
  }
  try {
    const { ok, status, text } = await fetchText(
      `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`);
    if (!ok) throw new Error(`YouTube RSS returned HTTP ${status}`);
    const videos = parseRss(text);
    const entry = { channelId, fetchedAt: now, videos };
    videosMemCache = entry;
    try { writeStore("youtube-cache.json", entry); } catch { /* memory cache still works */ }
    return { ...entry, cacheHit: false };
  } catch (err) {
    const stale = (videosMemCache?.channelId === channelId && videosMemCache) ||
      (() => { const f = readStore("youtube-cache.json", null);
               return f?.channelId === channelId ? f : null; })();
    if (stale) return { ...stale, cacheHit: true, stale: true, warning: err.message };
    throw err;
  }
}

/* ---------------- live detection --------------------------------------- */
const LIVE_TTL_MS = 2 * 60 * 1000;
let liveMemCache = null; // {channelId, checkedAt, result}
async function checkLive(channelId) {
  const now = Date.now();
  if (liveMemCache?.channelId === channelId && now - liveMemCache.checkedAt < LIVE_TTL_MS) {
    return { ...liveMemCache.result, cacheHit: true };
  }
  let result = { isLive: false, checkedAt: new Date(now).toISOString(), method: "channel-live-redirect+rss" };
  try {
    const page = await fetchText(`https://www.youtube.com/channel/${channelId}/live`);
    const watch = /[?&]v=([A-Za-z0-9_-]{11})/.exec(page.finalUrl || "");
    const isLiveNow = /"isLiveNow"\s*:\s*true/.test(page.text) ||
      /"liveBroadcastDetails"\s*:\s*\{[^}]*"isLiveNow"\s*:\s*true/.test(page.text);
    // RSS cross-check (cannot prove live by itself; only corroborates the
    // videoId / counts recent uploads). Never sufficient alone.
    let rssVideoIds = [];
    try { rssVideoIds = (await getVideos(channelId)).videos.map((v) => v.videoId); } catch { /* ignore */ }
    if (watch && isLiveNow) {
      const og = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i.exec(page.text);
      result = {
        isLive: true,
        videoId: watch[1],
        title: og ? decodeEntities(og[1]).trim() : "",
        url: `https://www.youtube.com/watch?v=${watch[1]}`,
        inRssFeed: rssVideoIds.includes(watch[1]),
        checkedAt: result.checkedAt,
        method: result.method,
      };
    } else {
      result = { ...result, rssChecked: rssVideoIds.length,
        note: watch
          ? "Redirected to a video but no isLiveNow marker found; treating as not live."
          : "No live redirect from /channel/<id>/live." };
    }
  } catch (err) {
    result = { ...result, note: `Live check failed (${err.message}); treating as not live.` };
  }
  liveMemCache = { channelId, checkedAt: now, result };
  return result;
}

/* ---------------- routes ----------------------------------------------- */
export function registerYouTube(app, helpers = {}) {
  const requireAuth = typeof helpers?.requireAuth === "function" ? helpers.requireAuth : ownRequireAuth;
  const adminOnly = requireRole("admin");

  // Current saved channel config (admin settings screen).
  app.get("/api/admin/youtube", requireAuth, adminOnly, (req, res) => {
    const { channelUrl, channelId, channelTitle, channelAvatar } = channelSettings();
    res.json({ configured: Boolean(channelId), channelUrl, channelId, channelTitle, channelAvatar });
  });

  // Resolve + save. Empty channelUrl clears the saved channel.
  app.post("/api/admin/youtube/resolve", requireAuth, adminOnly, async (req, res) => {
    const raw = String(req.body?.channelUrl ?? "").trim();
    if (!raw) {
      saveChannel({ channelUrl: "", channelId: "", channelTitle: "", channelAvatar: "" });
      videosMemCache = null; liveMemCache = null;
      return res.json({ configured: false, cleared: true, channelUrl: "", channelId: "", channelTitle: "" });
    }
    const parsed = parseChannelInput(raw);
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    let channelId = parsed.channelId || "";
    let channelTitle = "";
    let channelAvatar = "";
    let warning = "";
    try {
      const page = await fetchText(parsed.url);
      if (!page.ok) throw new Error(`YouTube returned HTTP ${page.status} for that channel page.`);
      const found = extractChannel(page.text);
      if (found.channelId) channelId = found.channelId;
      channelTitle = found.channelTitle;
      channelAvatar = found.channelAvatar;
      if (!channelId) {
        return res.status(422).json({
          error: "Could not find a channel ID on that page. Check the URL is the channel's own page (youtube.com/@handle), not a video or playlist.",
        });
      }
    } catch (err) {
      if (!channelId) {
        return res.status(502).json({ error: `Could not reach YouTube to resolve that channel: ${err.message}` });
      }
      warning = `Channel ID taken from the URL; title/avatar could not be fetched (${err.message}).`;
    }
    const channelUrl = `https://www.youtube.com/channel/${channelId}`;
    saveChannel({ channelUrl: parsed.url, channelId, channelTitle, channelAvatar });
    videosMemCache = null; liveMemCache = null;
    res.json({
      configured: true,
      channelUrl: parsed.url,
      canonicalUrl: channelUrl,
      channelId, channelTitle, channelAvatar,
      ...(warning ? { warning } : {}),
    });
  });

  app.get("/api/youtube/videos", requireAuth, async (req, res) => {
    const { channelUrl, channelId, channelTitle, channelAvatar } = channelSettings();
    if (!channelId) return res.json({ configured: false, videos: [] });
    // ?refresh=1 bypasses the 15-min cache, admin only (ignored otherwise).
    const force = req.query.refresh === "1" && roleOf(req.user) === "admin";
    try {
      const { videos, fetchedAt, cacheHit, stale, warning } = await getVideos(channelId, { force });
      res.json({
        configured: true,
        channel: { channelUrl, channelId, channelTitle, channelAvatar },
        videos,
        fetchedAt: new Date(fetchedAt).toISOString(),
        cache: { hit: Boolean(cacheHit), stale: Boolean(stale), ttlSeconds: VIDEOS_TTL_MS / 1000 },
        ...(warning ? { warning: `Serving cached videos; refresh failed: ${warning}` } : {}),
        note: "YouTube RSS returns only the ~15 most recent uploads (no API key).",
      });
    } catch (err) {
      res.status(502).json({ configured: true, error: `Could not fetch the channel's videos from YouTube: ${err.message}`, videos: [] });
    }
  });

  app.get("/api/youtube/live", requireAuth, async (req, res) => {
    const { channelId, channelTitle } = channelSettings();
    if (!channelId) {
      return res.json({ configured: false, isLive: false, checkedAt: new Date().toISOString(), method: "not-configured" });
    }
    const result = await checkLive(channelId);
    res.json({ configured: true, channelId, channelTitle, ...result });
  });
}
export default registerYouTube;
