// The Success Squad — Live classes via Jitsi Meet (meet.jit.si, free,
// no account/API key). A session is a uniquely-named Jitsi room:
//   https://meet.jit.si/successsquad-<slug>-<random>
// Students join in-app (Jitsi iframe/external API on web, link on mobile)
// using the jitsiUrl + embed hints returned by the API. Attendance and a
// simple polling chat are stored server-side in live.json.
//
// Streaming the class to YouTube is NOT built in and is not faked:
// GET /api/admin/live/stream-info explains the honest options (OBS +
// YouTube RTMP key, or self-hosted Jitsi + Jibri). See that endpoint.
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
import { randomBytes, randomUUID, createHmac, timingSafeEqual } from "node:crypto";

const root = path.dirname(fileURLToPath(import.meta.url));
const stateDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(root, "..", "data");
mkdirSync(stateDir, { recursive: true });

// Same exclusion guard as index.js: Sanskrit/Hindi are not offered.
const EXCLUDED_SUBJECT = /sanskrit|hindi|[\u0900-\u097F]/i;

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
// live.json shape: { sessions: [...] } (a bare array is also accepted on
// read, in case another tool wrote it that way).
function loadSessions() {
  const raw = readStore("live.json", { sessions: [] });
  const sessions = Array.isArray(raw) ? raw : raw?.sessions;
  return Array.isArray(sessions) ? sessions : [];
}
function saveSessions(sessions) {
  writeStore("live.json", { sessions });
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

/* ---------------- session helpers -------------------------------------- */
const slugify = (s) =>
  String(s || "class").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "class";
function uniqueRoomName(sessions, title) {
  for (let i = 0; i < 50; i++) {
    const room = `successsquad-${slugify(title)}-${randomBytes(3).toString("hex")}`;
    if (!sessions.some((s) => s.roomName === room)) return room;
  }
  return `successsquad-${slugify(title)}-${randomUUID().slice(0, 8)}`;
}
const jitsiUrl = (s) => `https://meet.jit.si/${s.roomName}`;
function embedHints(s, displayName) {
  return {
    domain: "meet.jit.si",
    roomName: s.roomName,
    jitsiUrl: jitsiUrl(s),
    // Hints for the Jitsi External API (web iframe) / mobile deep link.
    configOverwrite: {
      startWithAudioMuted: true,
      startWithVideoMuted: true,
      prejoinPageEnabled: false,
      disableDeepLinking: true,
      subject: s.title,
    },
    interfaceConfigOverwrite: {
      SHOW_JITSI_WATERMARK: false,
      MOBILE_APP_PROMO: false,
    },
    userInfo: displayName ? { displayName } : undefined,
  };
}
// Public view: no chat, no attendee identities (count only).
function publicSession(s) {
  const { chat, attendees, ...rest } = s;
  return {
    ...rest,
    jitsiUrl: jitsiUrl(s),
    embed: embedHints(s),
    attendeeCount: (attendees || []).filter((a) => !a.leftAt).length,
    reactions: { heart: 0, like: 0, fire: 0, clap: 0, ...(s.reactions || {}) },
    totalAttendees: (attendees || []).length,
    chatCount: (chat || []).length,
  };
}
const findSession = (sessions, id) => sessions.find((s) => s.id === id);
const isHostOrAdmin = (req, s) => roleOf(req.user) === "admin" || s.hostId === req.user.id;

/* ---------------- chat: profanity mask + rate limit -------------------- */
const PROFANITY = [
  "fuck", "shit", "bitch", "bastard", "asshole", "dick", "pussy", "whore",
  "slut", "nigger", "faggot", "madarchod", "bhenchod", "behenchod",
  "chutiya", "gandu", "randi", "harami", "kamina", "saala", "bsdk", "mc", "bc",
];
const PROFANITY_RE = new RegExp(`\\b(${PROFANITY.join("|")})\\b`, "gi");
const maskProfanity = (text) => text.replace(PROFANITY_RE, (m) => "*".repeat(m.length));
const chatHits = new Map(); // `${sessionId}:${userId}` -> [timestamps]
function chatRateLimited(sessionId, userId) {
  const now = Date.now();
  const key = `${sessionId}:${userId}`;
  const hits = (chatHits.get(key) || []).filter((t) => now - t < 60_000);
  if (hits.length >= 15) { chatHits.set(key, hits); return true; }
  hits.push(now);
  chatHits.set(key, hits);
  return false;
}

/* ---------------- routes ----------------------------------------------- */
export function registerLive(app, helpers = {}) {
  const requireAuth = typeof helpers?.requireAuth === "function" ? helpers.requireAuth : ownRequireAuth;
  const teacherOnly = requireRole("teacher");
  const adminOnly = requireRole("admin");

  /* ----- admin/teacher: manage sessions ----- */

  // Honest streaming info. Defined before /:id routes.
  app.get("/api/admin/live/stream-info", requireAuth, adminOnly, (req, res) => {
    res.json({
      streamKeySet: Boolean(process.env.YOUTUBE_STREAM_KEY),
      rtmpUrl: "rtmp://a.rtmp.youtube.com/live2",
      instructions: [
        "This app does not stream to YouTube by itself — Jitsi (meet.jit.si) has no built-in YouTube streaming on the free public instance. Nothing here is faked.",
        "Get your stream key: YouTube Studio (studio.youtube.com) -> Create -> Go live -> Stream settings -> copy the Stream key. Keep it secret; anyone with it can stream to your channel.",
        "Option A (simplest, free): teach on camera in OBS Studio (obsproject.com), add a Browser/Window capture if you also want the Jitsi room on screen, then OBS Settings -> Stream -> Service: YouTube, paste the stream key, Start Streaming. Students can watch on YouTube and/or join the Jitsi room here.",
        "Option B: self-host Jitsi with Jibri (the Jitsi recording/streaming component) on your own server; Jibri can push the room to YouTube RTMP. This needs a server with real CPU and Jibri setup — it is not available on meet.jit.si.",
        "Option C: paid Jitsi-as-a-Service (jaas.8x8.vc) includes recording/streaming features on paid plans.",
        "If you set the YOUTUBE_STREAM_KEY environment variable on the server, streamKeySet above becomes true (the key itself is never returned by this API).",
      ],
    });
  });

  app.post("/api/admin/live", requireAuth, teacherOnly, (req, res) => {
    const { title, classLevel, subject, scheduledAt, description } = req.body || {};
    const cleanTitle = String(title || "").trim().slice(0, 120);
    if (!cleanTitle) return res.status(400).json({ error: "Give the live class a title." });
    const cleanSubject = String(subject || "").trim().slice(0, 60);
    if (!cleanSubject) return res.status(400).json({ error: "Subject is required." });
    if (EXCLUDED_SUBJECT.test(cleanSubject)) {
      return res.status(400).json({ error: "That subject is not offered here." });
    }
    let cls = null;
    if (classLevel !== undefined && classLevel !== null && classLevel !== "") {
      cls = Number(classLevel);
      if (!Number.isInteger(cls) || cls < 1 || cls > 10) {
        return res.status(400).json({ error: "Class must be between 1 and 10." });
      }
    }
    let when = null;
    if (scheduledAt) {
      const d = new Date(scheduledAt);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ error: "scheduledAt must be a valid date/time." });
      when = d.toISOString();
    }
    const sessions = loadSessions();
    const session = {
      id: randomUUID(),
      title: cleanTitle,
      classLevel: cls,
      subject: cleanSubject,
      description: String(description || "").trim().slice(0, 1000),
      scheduledAt: when,
      roomName: uniqueRoomName(sessions, cleanTitle),
      status: "scheduled",
      hostId: req.user.id,
      hostName: req.user.name || "",
      createdAt: new Date().toISOString(),
      startedAt: null,
      endedAt: null,
      attendees: [],
      chat: [],
    };
    sessions.push(session);
    try { saveSessions(sessions); }
    catch { return res.status(500).json({ error: "Could not save the live class. Try again." }); }
    res.status(201).json({ session: publicSession(session) });
  });

  // All sessions incl. ended (teacher/admin management view).
  app.get("/api/admin/live", requireAuth, teacherOnly, (req, res) => {
    const sessions = loadSessions()
      .slice()
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ sessions: sessions.map(publicSession) });
  });

  function transition(action) {
    return (req, res) => {
      const sessions = loadSessions();
      const s = findSession(sessions, req.params.id);
      if (!s) return res.status(404).json({ error: "Live class not found." });
      if (!isHostOrAdmin(req, s)) {
        return res.status(403).json({ error: "Only the host teacher or an admin can do that." });
      }
      const now = new Date().toISOString();
      if (action === "start") {
        if (s.status === "ended") return res.status(409).json({ error: "This class has already ended." });
        if (s.status !== "live") { s.status = "live"; s.startedAt = now; }
      } else {
        if (s.status === "ended") return res.status(409).json({ error: "This class has already ended." });
        s.status = "ended";
        s.endedAt = now;
        for (const a of s.attendees || []) if (!a.leftAt) a.leftAt = now;
      }
      try { saveSessions(sessions); }
      catch { return res.status(500).json({ error: "Could not save. Try again." }); }
      res.json({ session: publicSession(s) });
    };
  }
  app.post("/api/admin/live/:id/start", requireAuth, teacherOnly, transition("start"));
  app.post("/api/admin/live/:id/end", requireAuth, teacherOnly, transition("end"));

  app.get("/api/admin/live/:id/attendance", requireAuth, teacherOnly, (req, res) => {
    const s = findSession(loadSessions(), req.params.id);
    if (!s) return res.status(404).json({ error: "Live class not found." });
    const attendees = (s.attendees || []).map((a) => ({
      ...a,
      durationMinutes: a.leftAt
        ? Math.round(((new Date(a.leftAt) - new Date(a.joinedAt)) / 60000) * 10) / 10
        : null,
    }));
    res.json({
      session: publicSession(s),
      attendees,
      totalJoins: attendees.length,
      uniqueAttendees: new Set(attendees.map((a) => a.userId)).size,
      currentlyIn: attendees.filter((a) => !a.leftAt).length,
    });
  });

  // Admin cleanup (e.g. removing a mistaken/test session entirely).
  app.delete("/api/admin/live/:id", requireAuth, adminOnly, (req, res) => {
    const sessions = loadSessions();
    const next = sessions.filter((s) => s.id !== req.params.id);
    if (next.length === sessions.length) return res.status(404).json({ error: "Live class not found." });
    try { saveSessions(next); }
    catch { return res.status(500).json({ error: "Could not delete. Try again." }); }
    res.json({ ok: true, deleted: true });
  });

  /* ----- students: discover, join, chat ----- */

  app.get("/api/live", requireAuth, (req, res) => {
    const sessions = loadSessions();
    const byWhen = (a, b) =>
      String(a.scheduledAt || a.createdAt).localeCompare(String(b.scheduledAt || b.createdAt));
    const liveNow = sessions.filter((s) => s.status === "live").sort(byWhen);
    const upcoming = sessions.filter((s) => s.status === "scheduled").sort(byWhen);
    const past = sessions.filter((s) => s.status === "ended")
      .sort((a, b) => String(b.endedAt || b.createdAt).localeCompare(String(a.endedAt || a.createdAt)))
      .slice(0, 20);
    res.json({
      liveNow: liveNow.map(publicSession),
      upcoming: upcoming.map(publicSession),
      past: past.map(publicSession),
    });
  });

  app.get("/api/live/:id", requireAuth, (req, res) => {
    const s = findSession(loadSessions(), req.params.id);
    if (!s) return res.status(404).json({ error: "Live class not found." });
    res.json({ session: publicSession(s) });
  });

  app.post("/api/live/:id/join", requireAuth, (req, res) => {
    const sessions = loadSessions();
    const s = findSession(sessions, req.params.id);
    if (!s) return res.status(404).json({ error: "Live class not found." });
    if (s.status === "ended") return res.status(409).json({ error: "This class has ended." });
    s.attendees = s.attendees || [];
    const alreadyIn = s.attendees.some((a) => a.userId === req.user.id && !a.leftAt);
    if (!alreadyIn) {
      s.attendees.push({
        userId: req.user.id,
        name: req.user.name || "",
        joinedAt: new Date().toISOString(),
        leftAt: null,
      });
      try { saveSessions(sessions); }
      catch { return res.status(500).json({ error: "Could not record your join. Try again." }); }
    }
    const displayName = req.user.name || "Student";
    res.json({
      session: publicSession(s),
      roomName: s.roomName,
      jitsiUrl: jitsiUrl(s),
      displayName,
      embed: embedHints(s, displayName),
      alreadyIn,
    });
  });

  app.post("/api/live/:id/leave", requireAuth, (req, res) => {
    const sessions = loadSessions();
    const s = findSession(sessions, req.params.id);
    if (!s) return res.status(404).json({ error: "Live class not found." });
    const open = (s.attendees || []).filter((a) => a.userId === req.user.id && !a.leftAt);
    if (open.length) {
      const now = new Date().toISOString();
      for (const a of open) a.leftAt = now;
      try { saveSessions(sessions); }
      catch { return res.status(500).json({ error: "Could not save. Try again." }); }
    }
    res.json({ ok: true, left: open.length > 0 });
  });

  app.get("/api/live/:id/chat", requireAuth, (req, res) => {
    const s = findSession(loadSessions(), req.params.id);
    if (!s) return res.status(404).json({ error: "Live class not found." });
    let afterMs = 0;
    if (req.query.after) {
      const raw = String(req.query.after);
      afterMs = /^\d+$/.test(raw) ? Number(raw) : Date.parse(raw);
      if (Number.isNaN(afterMs)) return res.status(400).json({ error: "?after must be an ISO timestamp or epoch milliseconds." });
    }
    const messages = (s.chat || []).filter((m) => Date.parse(m.createdAt) > afterMs);
    res.json({ messages, serverTime: new Date().toISOString(), status: s.status });
  });

  app.post("/api/live/:id/chat", requireAuth, (req, res) => {
    const sessions = loadSessions();
    const s = findSession(sessions, req.params.id);
    if (!s) return res.status(404).json({ error: "Live class not found." });
    if (s.status === "ended") return res.status(409).json({ error: "This class has ended; chat is closed." });
    const text = String(req.body?.text || "").trim().slice(0, 500);
    if (!text) return res.status(400).json({ error: "Message cannot be empty." });
    if (chatRateLimited(s.id, req.user.id)) {
      return res.status(429).json({ error: "Slow down — too many messages. Wait a minute." });
    }
    const message = {
      id: randomUUID(),
      userId: req.user.id,
      name: req.user.name || "",
      userName: req.user.name || "",
      text: maskProfanity(text),
      createdAt: new Date().toISOString(),
      at: new Date().toISOString(),
    };
    s.chat = [...(s.chat || []), message].slice(-500); // cap stored at 500
    try { saveSessions(sessions); }
    catch { return res.status(500).json({ error: "Could not send. Try again." }); }
    res.status(201).json({ message });
  });

  // YouTube-style reactions: tap counts, no chat spam.
  app.post("/api/live/:id/react", requireAuth, (req, res) => {
    const kind = String(req.body?.kind || "");
    if (!["heart", "like", "fire", "clap"].includes(kind)) {
      return res.status(400).json({ error: "Unknown reaction." });
    }
    const sessions = loadSessions();
    const s = findSession(sessions, req.params.id);
    if (!s) return res.status(404).json({ error: "Live class not found." });
    if (s.status === "ended") return res.status(409).json({ error: "This class has ended." });
    s.reactions = { heart: 0, like: 0, fire: 0, clap: 0, ...(s.reactions || {}) };
    s.reactions[kind] += 1;
    try { saveSessions(sessions); }
    catch { return res.status(500).json({ error: "Could not save. Try again." }); }
    res.json({ ok: true, reactions: s.reactions });
  });
}
export default registerLive;
