// The Success Squad — Node.js (Express) API + static frontend server.
// Data lives in ../data/*.json (seed files). Papers index is read live from
// ../../papers-index/ when the indexing agent has populated it; otherwise the
// verified CBSE seed in data/papers-seed.json is served and labelled as seed.
//
// 2026-12-14 direction change (Heitik): English only — Hindi removed
// everywhere server-side (same guard pattern as the Sanskrit exclusion),
// plus real email auth and a books API for the mobile app.
import express from "express";
import compression from "compression";
import { readFileSync, existsSync, writeFileSync, readdirSync, renameSync, statSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHmac } from "node:crypto";
import { isIP } from "node:net";
import { registerPaperViewer } from "./paper-viewer.js";
import { registerReader } from "./reader.js";
import { registerChapterNotes } from "./chapter-notes.js";
import { registerPlatform } from "./platform.js";
import { registerSiteConfig } from "./site-config.js";
import { registerOtp } from "./otp.js";
import { registerExtras } from "./extras.js";
import { registerExam } from "./exam.js";
import { DATA_DIR, readStore, writeStore } from "./stores.js";

const root = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(root, "..");
const dataDir = path.join(appDir, "data");
const papersIndexDir = path.join(appDir, "..", "papers-index");
const distDir = path.join(appDir, "dist");
const mobileDistDir = path.join(appDir, "..", "mobile", "dist");
const publicSiteDir = path.join(appDir, "public-site");
const PORT = process.env.PORT || 3000;
// Writable state (users, per-user sync stores, doubts, caches) lives in
// DATA_DIR when set (public hosting: point it at a persistent volume).
// Seed/content JSON always stays in app/data. Resolution is shared with
// every server module via stores.js so they all agree on the directory.
const stateDir = DATA_DIR;
mkdirSync(stateDir, { recursive: true });

const load = (p, fallback) => {
  try { return JSON.parse(readFileSync(p, "utf8")); } catch { return fallback; }
};
const curriculumRaw = load(path.join(dataDir, "curriculum.json"), { subjectsByBand: {}, chapters: [], resources: [], tutorTopics: [], words: [], roadmap: [] });
// Exclusions: Sanskrit (blueprint) and Hindi (2026-12-14, English only)
// never appear — guard every API surface, even if future data files
// reintroduce them. The Devanagari range also catches Hindi-script
// titles/subjects that don't contain the word "Hindi" (e.g. CBSE
// Hindi-medium marking schemes titled only in Devanagari).
const EXCLUDED_SUBJECT = /sanskrit|hindi|[\u0900-\u097F]/i;
const notExcluded = (v) => !EXCLUDED_SUBJECT.test(String(v ?? ""));
const curriculum = {
  ...curriculumRaw,
  // Accurate per-class subjects (65 slots) — the source of truth for
  // /api/subjects?class=N. subjectsByBand is kept only for backward
  // compatibility; it is a band union and must not drive per-class UI.
  subjectsByClass: Object.fromEntries(Object.entries(curriculumRaw.subjectsByClass || {}).map(([c, ss]) => [c, (ss || []).filter(notExcluded)])),
  subjectsByBand: Object.fromEntries(Object.entries(curriculumRaw.subjectsByBand || {}).map(([b, ss]) => [b, (ss || []).filter(notExcluded)])),
  chapters: (curriculumRaw.chapters || []).filter((c) => notExcluded(c.subject) && notExcluded(c.title)),
  resources: (curriculumRaw.resources || []).filter((r) => notExcluded(r.subject) && notExcluded(r.language) && notExcluded(r.title)),
  // Tutor topics: English steps only, Hindi steps and Hindi match keys dropped.
  tutorTopics: (curriculumRaw.tutorTopics || [])
    .filter((t) => notExcluded(t.title))
    .map((t) => ({ title: t.title, keys: (t.keys || []).filter(notExcluded), en: t.en || [] })),
  words: (curriculumRaw.words || []).filter((w) => notExcluded(JSON.stringify(w))),
  roadmap: (curriculumRaw.roadmap || []).filter((r) => notExcluded(JSON.stringify(r))),
};
// Questions: Hindi-subject questions removed from the served set, and the
// Hindi translation fields stripped from everything that remains.
const stripHindiFields = (q) => {
  const { question_hi, options_hi, explanation_hi, ...rest } = q;
  return rest;
};
const questionsOriginal = load(path.join(dataDir, "questions.json"), []).map((q) => ({ source: "original", ...q }));
const questionsExtracted = load(path.join(dataDir, "questions-extracted.json"), []);
// Wave 6 authored bank: IT 9-10, CT & AI 6-8, Vocational 6-8, Skill 9
// (app/scripts/questions_wave6.py). Same exclusion filtering as above.
const questionsWave6 = load(path.join(dataDir, "questions-authored-wave6.json"), []);
// Wave 7 authored bank: Art/PE 3-10, CT & AI 3-5, Class 9 core, Class 8 Maths/Science
// (app/scripts/questions_wave7.py). Same exclusion filtering as above.
const questionsWave7 = load(path.join(dataDir, "questions-authored-wave7.json"), []);
// Wave 8 authored bank: Classes 1-8 thin core subjects
// (app/scripts/questions_wave8.py). Same exclusion filtering as above.
const questionsWave8 = load(path.join(dataDir, "questions-authored-wave8.json"), []);
const questions = [...questionsOriginal, ...questionsExtracted, ...questionsWave6, ...questionsWave7, ...questionsWave8]
  .filter((q) => notExcluded(q.subject))
  .map(stripHindiFields);
// The question bank predates the 2026-27 subject names in places: older
// authored questions use "Computer Science" / "Environmental Studies"
// while the curriculum (and Wave 6) use the new names. Treat each pair as
// one subject when filtering so practice for either name sees both sets.
const QUESTION_SUBJECT_ALIASES = {
  "Computational Thinking and Artificial Intelligence": "Computer Science",
  "Computer Science": "Computational Thinking and Artificial Intelligence",
  EVS: "Environmental Studies",
  "Environmental Studies": "EVS",
};
const papersSeed = load(path.join(dataDir, "papers-seed.json"), []);
const doubtsPath = path.join(stateDir, "doubts.json");
let doubts = load(doubtsPath, []);

function bandFor(cls) {
  const n = Number(cls);
  if (n <= 2) return "1-2";
  if (n <= 5) return "3-5";
  if (n <= 8) return "6-8";
  return "9-10";
}

function loadPapers() {
  // Consume the external index if present (any .json file containing an array,
  // or an object with a papers/items array). Falls back to the verified seed.
  if (existsSync(papersIndexDir)) {
    const merged = [];
    for (const f of readdirSync(papersIndexDir).filter((x) => x.endsWith(".json"))) {
      const parsed = load(path.join(papersIndexDir, f), null);
      const arr = Array.isArray(parsed) ? parsed : parsed?.papers || parsed?.items || [];
      for (const p of arr) {
        merged.push({
          title: p.title || "Untitled paper",
          class: p.class ?? p.classLevel ?? null,
          subject: p.subject || "",
          year: p.year || "",
          type: p.type || "Sample Paper",
          source: p.source || p.sourceName || "External source",
          url: p.url || p.sourceUrl || p.link || "",
          language: p.language || "",
        });
      }
    }
    // _hi/_hindi file names are Hindi-medium variants titled in English.
    const valid = merged.filter((p) => p.url && notExcluded(p.subject) && notExcluded(p.title) && notExcluded(p.language) && !/(_hi|_hindi|-hindi|hindi[-_])/i.test(p.url));
    if (valid.length) return { papers: valid, origin: "papers-index" };
  }
  return {
    papers: papersSeed.filter((p) => notExcluded(p.subject) && notExcluded(p.title) && notExcluded(p.language)),
    origin: "cbse-seed",
  };
}

/* ---------------- books (data/books.json, written by books agent) ------- */
// Read with an mtime cache so a freshly landed books.json is picked up
// without a server restart. Defensive about schema: accepts an array or
// {books|items:[...]}, class/classLevel, url/pdfUrl/readUrl/link/sourceUrl.
const booksPath = path.join(dataDir, "books.json");
let booksCache = { mtimeMs: -1, books: [], present: false };
const bookUrlOf = (b) => b.url || b.pdfUrl || b.readUrl || b.link || b.sourceUrl || "";
function loadBooks() {
  let st = null;
  try { st = statSync(booksPath); } catch { /* not landed yet */ }
  if (!st) { booksCache = { mtimeMs: -1, books: [], present: false }; return booksCache; }
  if (st.mtimeMs === booksCache.mtimeMs) return booksCache;
  const parsed = load(booksPath, []);
  const arr = Array.isArray(parsed) ? parsed : parsed?.books || parsed?.items || [];
  const books = arr
    .map((b, i) => ({
      ...b,
      id: b.id ?? `book-${i + 1}`,
      title: b.title || b.name || "Untitled book",
      class: b.class ?? b.classLevel ?? null,
      subject: b.subject || "",
      source: b.source || b.publisher || "",
      url: bookUrlOf(b),
    }))
    .filter((b) => notExcluded(b.subject) && notExcluded(b.title) && notExcluded(b.language));
  booksCache = { mtimeMs: st.mtimeMs, books, present: true };
  return booksCache;
}

/* ---------------- email auth ------------------------------------------- */
// Passwords: scrypt (node:crypto) with a per-user 16-byte random salt,
// verified with timingSafeEqual. Never stored or returned in plain text.
// Tokens: JWT-style HS256 (HMAC-SHA256 via node:crypto), 30-day expiry.
// Secret: env AUTH_SECRET, else generated once and persisted to
// data/.auth-secret (mode 0600; keep it out of any zip/repo — see README).
// Logout: in-memory denylist of token ids (jti) until their expiry.
// NOTE: the denylist is lost on server restart; a logged-out token would
// become valid again after a restart until its 30-day expiry. Persisting
// it (or a per-user token version) is a known follow-up, not hidden.
// No SMTP is configured, so there is deliberately NO email verification
// or password-reset endpoint — nothing is faked.
const usersPath = path.join(stateDir, "users.json");
let users = load(usersPath, []);
if (!Array.isArray(users)) users = [];

/* Roles: student | teacher | admin, plus a disabled flag.
   There is deliberately NO seeded/demo account. The owner claims admin
   by signing up in the app with an email listed in ADMIN_EMAILS
   (comma-separated env; default is the owner's Gmail below) — that one
   account is then student/teacher/admin across website + app. Teachers
   are promoted by an admin via PATCH /api/admin/users/:id. */
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS !== undefined
  ? process.env.ADMIN_EMAILS
  : "froxai07@gmail.com")
  .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
const ROLES = ["student", "teacher", "admin"];
const ADMIN_CLAIM_CODE = process.env.ADMIN_CLAIM_CODE || "";
// First-run setup (no env edits needed): public repo reveals the admin
// email and the free-tier disk resets users on redeploy, so email alone
// must NEVER grant admin. If ADMIN_CLAIM_CODE env is set, that code is
// required. Otherwise, while no admin account exists, the server
// generates a one-time claim code at boot and prints it ONLY to the
// server log (Render dashboard -> Logs). The owner signs up with an
// ADMIN_EMAILS address + that code (signup field "Teacher/admin code")
// and becomes admin; the code then stops working. A restart before
// claiming generates a fresh code — always use the latest log line.
const hasAdmin = () => users.some((u) => u.role === "admin" && !u.disabled);
let setupClaimCode = "";
if (!ADMIN_CLAIM_CODE && !hasAdmin()) {
  setupClaimCode = randomBytes(6).toString("hex").toUpperCase().replace(/(.{4})(.{4})(.{4})/, "$1-$2-$3");
  console.log("============================================================");
  console.log("[setup] NO ADMIN ACCOUNT YET. One-time admin claim code:");
  console.log(`[setup] ADMIN CLAIM CODE: ${setupClaimCode}`);
  console.log(`[setup] Sign up in the app/website with ${ADMIN_EMAILS[0] || "the admin email"}`);
  console.log("[setup] and enter this code in the 'Teacher/admin code' field.");
  console.log("[setup] Code works once, only until an admin exists. A server");
  console.log("[setup] restart before claiming prints a NEW code — use the");
  console.log("[setup] latest one in the logs. Never share this code.");
  console.log("============================================================");
}
const roleForNewUser = (email, claimCode) => {
  if (!ADMIN_EMAILS.includes(email)) return "student";
  const code = String(claimCode || "").trim().toUpperCase();
  if (ADMIN_CLAIM_CODE) return code === ADMIN_CLAIM_CODE.toUpperCase() ? "admin" : "student";
  if (setupClaimCode && !hasAdmin() && code === setupClaimCode) {
    setupClaimCode = ""; // one-time: burned on successful claim
    console.log("[setup] Admin claimed. One-time claim code disabled.");
    return "admin";
  }
  return "student";
};
// Normalise pre-role accounts: missing/invalid role defaults to student,
// except an ADMIN_EMAILS address, which becomes admin (owner who signed
// up before roles existed). A valid stored role is never overridden, so
// an admin demotion sticks across restarts.
let usersNormalised = false;
for (const u of users) {
  if (!ROLES.includes(u.role)) { u.role = roleForNewUser(String(u.email || "").toLowerCase()); usersNormalised = true; }
  if (typeof u.disabled !== "boolean") { u.disabled = false; usersNormalised = true; }
  if (typeof u.leaderboardOptIn !== "boolean") { u.leaderboardOptIn = false; usersNormalised = true; }
}

function authSecret() {
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32) {
    return process.env.AUTH_SECRET;
  }
  // Missing/short AUTH_SECRET must not crash the deploy (Render manual
  // form). Generate a strong random secret instead; sessions reset when
  // the instance/disk is replaced. Set AUTH_SECRET >=32 chars in the
  // host env for stable sessions across redeploys.
  console.warn("[auth] WARNING: AUTH_SECRET env var missing or shorter than 32 characters. Generating a strong random ephemeral secret; login sessions will reset on restart/redeploy. Set AUTH_SECRET to a long random value (openssl rand -hex 32) for stable sessions.");
  const secretPath = path.join(stateDir, ".auth-secret");
  try {
    const existing = readFileSync(secretPath, "utf8").trim();
    if (existing.length >= 32) return existing;
  } catch { /* generate below */ }
  const secret = randomBytes(32).toString("hex");
  try { writeFileSync(secretPath, secret + "\n", { mode: 0o600 }); } catch { /* ephemeral in-memory only */ }
  return secret;
}
const AUTH_SECRET = authSecret();
const TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

function saveUsers() {
  const tmp = `${usersPath}.tmp-${process.pid}`;
  writeFileSync(tmp, JSON.stringify(users, null, 1), { mode: 0o600 });
  renameSync(tmp, usersPath); // atomic replace
}
if (usersNormalised) { try { saveUsers(); } catch { /* in-memory roles still apply */ } }

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 };
function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const passHash = scryptSync(password, salt, SCRYPT.keylen, SCRYPT).toString("hex");
  return { salt, passHash };
}
function verifyPassword(password, salt, expectedHex) {
  const actual = scryptSync(password, salt, SCRYPT.keylen, SCRYPT);
  const expected = Buffer.from(expectedHex || "", "hex");
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}
// Dummy credentials so unknown-email logins cost the same scrypt work.
const DUMMY = hashPassword(randomBytes(16).toString("hex"));

const b64url = (buf) => Buffer.from(buf).toString("base64url");
function signToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({
    sub: user.id, email: user.email, name: user.name, role: user.role || "student",
    iat: now, exp: now + TOKEN_TTL_SECONDS, jti: randomUUID(),
  }));
  const sig = createHmac("sha256", AUTH_SECRET).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${sig}`;
}
const tokenDenylist = new Map(); // jti -> exp (unix seconds)
function verifyToken(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  const [header, payload, sig] = parts;
  const expected = createHmac("sha256", AUTH_SECRET).update(`${header}.${payload}`).digest();
  let given;
  try { given = Buffer.from(sig, "base64url"); } catch { return null; }
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let claims;
  try {
    const head = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
    if (head.alg !== "HS256") return null;
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch { return null; }
  const now = Math.floor(Date.now() / 1000);
  if (!claims.sub || !claims.exp || claims.exp <= now) return null;
  if (claims.jti && tokenDenylist.has(claims.jti)) return null;
  return claims;
}

const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email,
  role: ROLES.includes(u.role) ? u.role : "student",
  disabled: Boolean(u.disabled),
  leaderboardOptIn: Boolean(u.leaderboardOptIn),
  classLevel: u.classLevel ?? null, goal: u.goal ?? "",
  // Accessibility prefs (client applies them; server just persists).
  fontScale: typeof u.fontScale === "number" ? u.fontScale : 1,
  highContrast: Boolean(u.highContrast),
  dyslexiaFont: Boolean(u.dyslexiaFont),
  preferences: u.preferences ?? {}, createdAt: u.createdAt,
});
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const validClassLevel = (v) => v === null || v === undefined ||
  (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 10);

// Basic in-memory rate limit for auth attempts: 20 per 15 min per IP.
const authAttempts = new Map(); // ip -> {count, resetAt}
function authRateLimit(req, res, next) {
  const now = Date.now();
  const key = req.ip || req.socket?.remoteAddress || "unknown";
  let entry = authAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + 15 * 60 * 1000 };
    authAttempts.set(key, entry);
  }
  entry.count++;
  if (entry.count > 20) {
    return res.status(429).json({ error: "Too many attempts. Try again in a few minutes." });
  }
  next();
}

function requireAuth(req, res, next) {
  const match = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || "");
  const claims = match ? verifyToken(match[1]) : null;
  const user = claims ? users.find((u) => u.id === claims.sub) : null;
  if (!user) return res.status(401).json({ error: "Sign in required." });
  // Role/disabled are read from the live user record, not the JWT claim,
  // so a promotion, demotion or disable takes effect immediately even
  // for tokens issued earlier.
  if (user.disabled) return res.status(403).json({ error: "This account has been disabled. Contact your teacher." });
  req.user = user;
  req.tokenClaims = claims;
  next();
}

// requireRole("teacher", "admin") = teacher-or-above gate. A signed-in
// student hitting an admin/teacher API gets 403 (not 401).
function requireRole(...roles) {
  return (req, res, next) => {
    requireAuth(req, res, () => {
      if (!roles.includes(req.user.role)) {
        return res.status(403).json({ error: "You do not have permission to do that." });
      }
      next();
    });
  };
}

const app = express();
app.set("trust proxy", 1); // Render/Fly/Railway terminate TLS in front of us
app.disable("x-powered-by");
// Helmet-style headers (no extra dependency). CSP is left to the static
// app shell because Expo web needs inline bootstrap; frame/sniff/referrer
// protections below do not break it.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", 'camera=(self "https://meet.jit.si"), microphone=(self "https://meet.jit.si"), display-capture=(self "https://meet.jit.si"), geolocation=()');
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  if (req.secure || req.headers["x-forwarded-proto"] === "https") {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use(compression());
app.use(express.json({ limit: "100kb" }));
// CORS for the mobile app / Expo web (different origin than the API).
app.use("/api", (req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "86400");
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

app.post("/api/auth/register", authRateLimit, (req, res) => {
  const { name, email, password, classLevel, adminClaimCode } = req.body || {};
  const cleanName = String(name || "").trim().slice(0, 80);
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanName) return res.status(400).json({ error: "Name is required." });
  if (!EMAIL_RE.test(cleanEmail)) return res.status(400).json({ error: "Enter a valid email address." });
  if (typeof password !== "string" || password.length < 8) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }
  if (password.length > 200) return res.status(400).json({ error: "Password is too long." });
  if (!validClassLevel(classLevel)) return res.status(400).json({ error: "Class must be between 1 and 10." });
  if (users.some((u) => u.email === cleanEmail)) {
    return res.status(409).json({ error: "An account with this email already exists. Sign in instead." });
  }
  // Anti-squat: the admin email (public in repo) can only register WITH
  // a valid claim code; otherwise anyone could register it first as a
  // student and lock the owner out / confuse the claim flow.
  const role = roleForNewUser(cleanEmail, String(adminClaimCode || ""));
  if (ADMIN_EMAILS.includes(cleanEmail) && role !== "admin") {
    return res.status(403).json({ error: "This email is reserved for the owner. Enter the admin claim code from the server logs (Render -> Logs -> ADMIN CLAIM CODE) in the Teacher/admin code field." });
  }
  const { salt, passHash } = hashPassword(password);
  const user = {
    id: randomUUID(), name: cleanName, email: cleanEmail, passHash, salt,
    role, disabled: false, leaderboardOptIn: false,
    classLevel: classLevel == null ? null : Number(classLevel),
    goal: "", preferences: {}, createdAt: new Date().toISOString(),
  };
  users.push(user);
  try { saveUsers(); } catch {
    users = users.filter((u) => u.id !== user.id);
    return res.status(500).json({ error: "Could not create your account. Try again." });
  }
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
});

app.post("/api/auth/login", authRateLimit, (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const user = users.find((u) => u.email === email);
  const ok = user
    ? verifyPassword(password, user.salt, user.passHash)
    : verifyPassword(password, DUMMY.salt, DUMMY.passHash) && false;
  if (!ok) return res.status(401).json({ error: "Invalid email or password." });
  if (user.disabled) return res.status(403).json({ error: "This account has been disabled. Contact your teacher." });
  res.json({ token: signToken(user), user: publicUser(user) });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.patch("/api/auth/me", requireAuth, (req, res) => {
  const { name, classLevel, goal, preferences, leaderboardOptIn, fontScale, highContrast, dyslexiaFont } = req.body || {};
  if (fontScale !== undefined) {
    const scale = Number(fontScale);
    if (!Number.isFinite(scale) || scale < 0.8 || scale > 1.6) {
      return res.status(400).json({ error: "fontScale must be between 0.8 and 1.6." });
    }
    req.user.fontScale = scale;
  }
  for (const [field, value] of [["highContrast", highContrast], ["dyslexiaFont", dyslexiaFont]]) {
    if (value !== undefined) {
      if (typeof value !== "boolean") {
        return res.status(400).json({ error: `${field} must be true or false.` });
      }
      req.user[field] = value;
    }
  }
  if (leaderboardOptIn !== undefined) {
    if (typeof leaderboardOptIn !== "boolean") {
      return res.status(400).json({ error: "leaderboardOptIn must be true or false." });
    }
    req.user.leaderboardOptIn = leaderboardOptIn;
  }
  if (name !== undefined) {
    const cleanName = String(name).trim().slice(0, 80);
    if (!cleanName) return res.status(400).json({ error: "Name cannot be empty." });
    req.user.name = cleanName;
  }
  if (classLevel !== undefined) {
    if (!validClassLevel(classLevel)) return res.status(400).json({ error: "Class must be between 1 and 10." });
    req.user.classLevel = classLevel == null ? null : Number(classLevel);
  }
  if (goal !== undefined) req.user.goal = String(goal).slice(0, 200);
  if (preferences !== undefined) {
    if (!preferences || typeof preferences !== "object" || Array.isArray(preferences)) {
      return res.status(400).json({ error: "Preferences must be an object." });
    }
    if (JSON.stringify(preferences).length > 4096) {
      return res.status(400).json({ error: "Preferences are too large." });
    }
    req.user.preferences = preferences;
  }
  try { saveUsers(); } catch { return res.status(500).json({ error: "Could not save. Try again." }); }
  res.json({ user: publicUser(req.user) });
});

app.delete("/api/auth/me", requireAuth, (req, res) => {
  const { jti, exp } = req.tokenClaims;
  users = users.filter((u) => u.id !== req.user.id);
  try { saveUsers(); } catch { return res.status(500).json({ error: "Could not delete your account. Try again." }); }
  if (jti) tokenDenylist.set(jti, exp);
  res.json({ ok: true, deleted: true });
});

app.post("/api/auth/logout", requireAuth, (req, res) => {
  const { jti, exp } = req.tokenClaims;
  if (jti) {
    const now = Math.floor(Date.now() / 1000);
    for (const [id, expiry] of tokenDenylist) if (expiry <= now) tokenDenylist.delete(id);
    tokenDenylist.set(jti, exp);
  }
  res.json({ ok: true });
});

app.get("/api/health", (req, res) => {
  const { papers, origin } = loadPapers();
  res.json({
    ok: true, service: "the-success-squad",
    questions: questions.length, papers: papers.length, papersOrigin: origin,
    books: loadBooks().books.length, users: users.length,
    auth: { enabled: true, method: "email-password", sameAccountWebAndApp: true },
    subjects: [...new Set(Object.values(curriculum.subjectsByClass).flat())].length,
    subjectSlots: Object.values(curriculum.subjectsByClass).reduce((n, ss) => n + ss.length, 0),
    chapters: ALL_CHAPTERS.length,
  });
});

app.get("/api/classes", (req, res) => {
  res.json(Array.from({ length: 10 }, (_, i) => ({ class: i + 1, band: bandFor(i + 1) })));
});

app.get("/api/subjects", (req, res) => {
  const cls = req.query.class;
  if (cls) {
    const n = Number(cls);
    // Accurate per-class list (subjectsByClass), NOT the band union:
    // e.g. Class 1 has 4 subjects, Class 6 has 8, Class 10 has no
    // Skill Education even though Class 9 does.
    return res.json({ class: n, band: bandFor(n), subjects: curriculum.subjectsByClass[String(n)] || [] });
  }
  res.json(curriculum.subjectsByClass);
});

// Chapters come from the detailed per-class data (curriculum.classes),
// so ?class=10&subject=Mathematics returns exactly Class 10's 14 maths
// chapters — not the 9-10 band union. Backward compatible: class-only,
// subject-only, q-only, band-only and no-param calls still work, and
// every chapter keeps {band, subject, title, topics} plus class/n/
// bookTitle/pdfUrl where the source provides them.
const SUBJECT_ALIASES = { "environmental studies": "EVS", evs: "EVS" };
const canonicalSubject = (v) => SUBJECT_ALIASES[String(v || "").trim().toLowerCase()] || String(v || "").trim();
function detailedChapters() {
  const out = [];
  for (const [clsKey, detail] of Object.entries(curriculumRaw.classes || {})) {
    const cls = Number(detail.class ?? clsKey);
    for (const subj of detail.subjects || []) {
      if (!notExcluded(subj.subject)) continue;
      for (const ch of subj.chapters || []) {
        if (!notExcluded(ch.title)) continue;
        out.push({
          class: cls, band: detail.band || bandFor(cls),
          subject: subj.subject, officialSubject: subj.officialSubject || subj.subject,
          bookTitle: ch.bookTitle || subj.bookTitle || "",
          n: ch.n ?? null, title: ch.title, topics: (ch.topics || []).filter(notExcluded),
          source: subj.source || "", sourceUrl: subj.sourceUrl || "",
          pdfUrl: ch.pdfUrl || null,
        });
      }
    }
  }
  return out;
}
const ALL_CHAPTERS = detailedChapters().length ? detailedChapters() : curriculum.chapters;
app.get("/api/chapters", (req, res) => {
  let out = ALL_CHAPTERS;
  if (req.query.class) out = out.filter((c) => Number(c.class) === Number(req.query.class));
  else if (req.query.band) out = out.filter((c) => c.band === String(req.query.band));
  if (req.query.subject) {
    const wanted = canonicalSubject(req.query.subject).toLowerCase();
    out = out.filter((c) => canonicalSubject(c.subject).toLowerCase() === wanted);
  }
  if (req.query.q) {
    const q = String(req.query.q).toLowerCase();
    out = out.filter((c) => (c.title + " " + (c.topics || []).join(" ") + " " + c.subject).toLowerCase().includes(q));
  }
  res.json(out);
});

app.get("/api/questions", (req, res) => {
  let out = questions;
  if (req.query.class) out = out.filter((q) => q.class === Number(req.query.class));
  if (req.query.subject) {
    const alias = QUESTION_SUBJECT_ALIASES[req.query.subject];
    out = out.filter((q) => q.subject === req.query.subject || (alias && q.subject === alias));
  }
  if (req.query.difficulty) out = out.filter((q) => q.difficulty === req.query.difficulty);
  if (req.query.type) out = out.filter((q) => q.type === req.query.type);
  if (req.query.source) out = out.filter((q) => (q.source || "original") === req.query.source);
  if (req.query.q) {
    const s = String(req.query.q).toLowerCase();
    out = out.filter((q) => (q.question_en + " " + q.chapter + " " + q.subject).toLowerCase().includes(s));
  }
  const total = out.length;
  const page = Math.max(1, Number(req.query.page) || 1);
  const per = Math.min(100, Math.max(1, Number(req.query.per) || 20));
  res.json({ total, page, per, pages: Math.ceil(total / per), items: out.slice((page - 1) * per, page * per) });
});

app.get("/api/questions/meta", (req, res) => {
  const byClass = {}, bySubject = {}, byType = {}, bySource = {};
  for (const q of questions) {
    byClass[q.class] = (byClass[q.class] || 0) + 1;
    bySubject[q.subject] = (bySubject[q.subject] || 0) + 1;
    byType[q.type] = (byType[q.type] || 0) + 1;
    bySource[q.source || "original"] = (bySource[q.source || "original"] || 0) + 1;
  }
  res.json({ total: questions.length, byClass, bySubject, byType, bySource });
});

app.get("/api/papers", (req, res) => {
  const { papers, origin } = loadPapers();
  let out = papers;
  if (req.query.class) out = out.filter((p) => Number(p.class) === Number(req.query.class));
  if (req.query.subject) out = out.filter((p) => p.subject.toLowerCase().includes(String(req.query.subject).toLowerCase()));
  if (req.query.year) out = out.filter((p) => String(p.year).includes(String(req.query.year)));
  if (req.query.type) out = out.filter((p) => p.type === req.query.type);
  if (req.query.q) {
    const s = String(req.query.q).toLowerCase();
    out = out.filter((p) => (p.title + " " + p.subject + " " + p.source).toLowerCase().includes(s));
  }
  const total = out.length;
  const page = Math.max(1, Number(req.query.page) || 1);
  const per = Math.min(100, Math.max(1, Number(req.query.per) || 24));
  const facets = {
    subjects: [...new Set(papers.map((p) => p.subject))].sort(),
    years: [...new Set(papers.map((p) => String(p.year)))].sort(),
    types: [...new Set(papers.map((p) => p.type))].sort(),
    classes: [...new Set(papers.map((p) => p.class).filter(Boolean))].sort((a, b) => a - b),
  };
  res.json({ total, page, per, pages: Math.ceil(total / per), origin, facets, items: out.slice((page - 1) * per, page * per) });
});

// In-site paper viewer: GET /api/papers/view?url=… (allowlisted proxy,
// see server/paper-viewer.js). Registered before the static fallback.
// Its allowlist comes from loadPapers(), so Hindi/Sanskrit papers are
// not viewable either.
registerPaperViewer(app, { loadPapers, appDir, papersIndexDir, cacheDir: process.env.PAPER_CACHE_DIR || path.join(stateDir, "paper-cache") });

// Native reader (page images / text / article blocks) + search +
// bookmarks/notes/downloads/progress. See server/reader.js.
// Chapter revision notes + flashcards (every chapter Classes 1-10,
// including Art + Physical Education). Registered BEFORE
// the reader so GET /api/notes?class=&subject=&chapter= serves chapter
// notes, while bare GET /api/notes falls through to per-user notes CRUD.
registerChapterNotes(app, { dataDir, notExcluded });

registerReader(app, { loadPapers, loadBooks, questions, dataDir, stateDir, appDir, requireAuth, notExcluded });

// Platform: roles/admin, announcements, assignments, timetable,
// leaderboard, notifications, community, settings. See server/platform.js.
const moduleCtx = {
  requireAuth, requireRole, publicUser, notExcluded, validClassLevel,
  getUsers: () => users, saveUsers,
  // For otp.js: token signing, role claim, password hashing, and an
  // HMAC (keyed by the auth secret) so OTP codes are never stored plain.
  signToken, roleForNewUser, hashPassword, isAdminEmail: (e) => ADMIN_EMAILS.includes(String(e||'').toLowerCase()),
  hashOtp: (email, code) =>
    createHmac("sha256", AUTH_SECRET).update(`otp:${email}:${code}`).digest("hex"),
  readStore, writeStore, DATA_DIR, stateDir, dataDir, appDir,
  loadPapers, loadBooks, questions,
  contentCounts: () => ({
    questions: questions.length,
    papers: loadPapers().papers.length,
    books: loadBooks().books.length,
    chapters: ALL_CHAPTERS.length,
  }),
};
registerPlatform(app, moduleCtx);

// Owner website controls + app update system: public GET /api/app-version
// + /api/site-config, admin-only PUTs. See server/site-config.js.
registerSiteConfig(app, moduleCtx);

// Email OTP login (SMTP via nodemailer; honest 503 when unconfigured).
registerOtp(app, moduleCtx);

// Extras: planner, reminders, focus, formulas, dictionary, periodic
// table, geo quiz, achievements, certificates, parent view, doubt inbox
// (extends the legacy /api/doubts below — registered first, so it owns
// that path compatibly), polls, events, offline packs, export, help.
// See server/extras.js.
registerExtras(app, moduleCtx);

// Exam mode: official previous-year/sample papers with marking-scheme
// pairing, exam countdown + syllabus checklist sync, progress write
// alias, revision weak-topics. See server/exam.js.
registerExam(app, moduleCtx);

// Optional YouTube / live-class modules (server/youtube.js, server/live.js,
// built separately). Each exports a register function — registerYoutube /
// registerYouTube / registerLive / registerLiveSessions / register /
// default — called as register(app, ctx) with the same ctx as platform
// (requireAuth, requireRole, readStore/writeStore for settings.json,
// getUsers, …). Missing or broken optional modules must never stop the
// core server: log and continue without them.
for (const modPath of ["./youtube.js", "./live.js"]) {
  try {
    const mod = await import(modPath);
    const register = mod.registerYoutube || mod.registerYouTube ||
      mod.registerLive || mod.registerLiveSessions || mod.register || mod.default;
    if (typeof register === "function") {
      register(app, moduleCtx);
      if (modPath === "./live.js") moduleCtx.liveModuleMounted = true;
      console.log(`Mounted optional module ${modPath}`);
    } else {
      console.warn(`Optional module ${modPath} has no register function; skipped.`);
    }
  } catch (err) {
    if (err?.code === "ERR_MODULE_NOT_FOUND" && String(err.message).includes(modPath.slice(2))) {
      console.log(`Optional module ${modPath} not present yet; continuing without it.`);
    } else {
      console.error(`Optional module ${modPath} failed to load; continuing without it:`, err?.message || err);
    }
  }
}

/* ---------------- books API -------------------------------------------- */
app.get("/api/books/meta", (req, res) => {
  const { books, present } = loadBooks();
  const byClass = {}, bySubject = {}, byClassSubject = {}, bySource = {};
  for (const b of books) {
    const cls = b.class ?? "unknown";
    byClass[cls] = (byClass[cls] || 0) + 1;
    bySubject[b.subject || "unknown"] = (bySubject[b.subject || "unknown"] || 0) + 1;
    byClassSubject[cls] = byClassSubject[cls] || {};
    byClassSubject[cls][b.subject || "unknown"] = (byClassSubject[cls][b.subject || "unknown"] || 0) + 1;
    bySource[b.source || "unknown"] = (bySource[b.source || "unknown"] || 0) + 1;
  }
  res.json({
    total: books.length, present,
    ...(present ? {} : { note: "data/books.json not present yet; serving an empty library." }),
    byClass, bySubject, byClassSubject, bySource,
  });
});

app.get("/api/books", (req, res) => {
  const { books, present } = loadBooks();
  let out = books;
  if (req.query.class) out = out.filter((b) => Number(b.class) === Number(req.query.class));
  if (req.query.subject) out = out.filter((b) => b.subject.toLowerCase() === String(req.query.subject).toLowerCase());
  if (req.query.q) {
    const s = String(req.query.q).toLowerCase();
    out = out.filter((b) => `${b.title} ${b.subject} ${b.author || ""} ${b.source}`.toLowerCase().includes(s));
  }
  const total = out.length;
  const page = Math.max(1, Number(req.query.page) || 1);
  const per = Math.min(100, Math.max(1, Number(req.query.per) || 24));
  res.json({ total, page, per, pages: Math.ceil(total / per), present, items: out.slice((page - 1) * per, page * per) });
});

// Book read proxy: only URLs present verbatim in books.json (SSRF-safe,
// same allowlist pattern as the paper viewer). Streams PDFs inline;
// HTML is served script-less under a sandbox CSP; anything else is an
// honest JSON error. Registered before /api/books/:id.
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
    return h === "::1" || h === "::" || /^fe[89ab]/.test(h) || h.startsWith("fc") || h.startsWith("fd");
  }
  return false;
}
let bookFetchPromise = null;
function getBookFetch() {
  if (!bookFetchPromise) {
    bookFetchPromise = (async () => {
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
  return bookFetchPromise;
}
const MAX_BOOK_BYTES = 60 * 1024 * 1024;
// In-memory LRU cache so PDF range/repeat reads don't re-download the
// whole book from the source every time (upstream can be slow).
const bookCache = new Map(); // url -> {buffer, contentType, isPdf}
let bookCacheBytes = 0;
const MAX_BOOK_CACHE_BYTES = 256 * 1024 * 1024;
function cacheBook(url, entry) {
  if (entry.buffer.length > MAX_BOOK_CACHE_BYTES) return;
  const old = bookCache.get(url);
  if (old) bookCacheBytes -= old.buffer.length;
  bookCache.set(url, entry);
  bookCacheBytes += entry.buffer.length;
  while (bookCacheBytes > MAX_BOOK_CACHE_BYTES) {
    const [oldestUrl, oldest] = bookCache.entries().next().value;
    if (oldestUrl === url) break;
    bookCache.delete(oldestUrl);
    bookCacheBytes -= oldest.buffer.length;
  }
}
app.get("/api/books/view", async (req, res) => {
  const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
  const { books } = loadBooks();
  const book = books.find((b) => b.url && b.url === rawUrl);
  if (!book) {
    return res.status(403).json({ error: "This URL is not in the books library, so the viewer will not fetch it.", code: "not_allowlisted" });
  }
  let current;
  try { current = new URL(rawUrl); } catch { return res.status(403).json({ error: "Invalid book URL.", code: "not_allowlisted" }); }
  if ((current.protocol !== "http:" && current.protocol !== "https:") || current.username || current.password || isPrivateHost(current.hostname)) {
    return res.status(403).json({ error: "That host cannot be viewed through the proxy.", code: "not_allowlisted" });
  }
  try {
    let buffer, contentType, isPdf;
    const cached = bookCache.get(rawUrl);
    if (cached) {
      ({ buffer, contentType, isPdf } = cached);
      res.setHeader("X-Book-Cache", "hit");
    } else {
    const doFetch = await getBookFetch();
    const signal = AbortSignal.timeout(60_000);
    let upstream = null;
    for (let hop = 0; hop <= 5; hop++) {
      upstream = await doFetch(current.href, {
        redirect: "manual", signal,
        headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36", accept: "application/pdf,text/html,*/*;q=0.8" },
      });
      if (![301, 302, 303, 307, 308].includes(upstream.status)) break;
      const location = upstream.headers.get("location");
      try { await upstream.body?.cancel(); } catch { /* ignore */ }
      if (!location || hop === 5) return res.status(502).json({ error: "The book source redirected too many times.", code: "upstream_error" });
      const target = new URL(location, current);
      if ((target.protocol !== "http:" && target.protocol !== "https:") || target.username || target.password || isPrivateHost(target.hostname)) {
        return res.status(502).json({ error: "The book source redirected to a host that is not allowed through the viewer.", code: "blocked_redirect" });
      }
      current = target;
    }
    if (!upstream.ok) {
      try { await upstream.body?.cancel(); } catch { /* ignore */ }
      return res.status(502).json({ error: `The book source returned HTTP ${upstream.status}.`, code: "upstream_error", upstreamStatus: upstream.status });
    }
    const declared = Number(upstream.headers.get("content-length") || 0);
    if (declared > MAX_BOOK_BYTES) {
      try { await upstream.body?.cancel(); } catch { /* ignore */ }
      return res.status(502).json({ error: "This book is larger than the viewer's 60 MB limit.", code: "too_large" });
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of upstream.body) {
      total += chunk.length;
      if (total > MAX_BOOK_BYTES) {
        try { await upstream.body.cancel(); } catch { /* ignore */ }
        return res.status(502).json({ error: "This book is larger than the viewer's 60 MB limit.", code: "too_large" });
      }
      chunks.push(Buffer.from(chunk));
    }
    buffer = Buffer.concat(chunks, total);
    contentType = (upstream.headers.get("content-type") || "").toLowerCase();
    isPdf = buffer.subarray(0, 5).toString("latin1") === "%PDF-" || contentType.includes("application/pdf");
    if (isPdf || contentType.includes("text/html")) cacheBook(rawUrl, { buffer, contentType, isPdf });
    res.setHeader("X-Book-Cache", "miss");
    }
    res.setHeader("X-Book-Source", book.source || "");
    res.setHeader("X-Book-Title", encodeURIComponent(book.title || ""));
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, max-age=86400");
    if (isPdf) {
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="${String(book.title).replace(/[^\w\- ]+/g, " ").trim().replace(/\s+/g, "-").slice(0, 80) || "book"}.pdf"`);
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
    }
    if (contentType.includes("text/html") || contentType.includes("application/xhtml")) {
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.setHeader("Content-Security-Policy", "sandbox; default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; font-src https: data:");
      res.setHeader("Content-Length", buffer.length);
      return res.end(buffer);
    }
    return res.status(502).json({ error: `The book source returned ${contentType || "an unknown content type"}, which the viewer cannot display.`, code: "unsupported_content" });
  } catch (err) {
    if (res.headersSent) return res.end();
    const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
    return res.status(timedOut ? 504 : 502).json({
      error: timedOut ? "The book source did not respond within 60s." : "Could not reach the book source.",
      code: timedOut ? "upstream_timeout" : "upstream_unreachable",
    });
  }
});

app.get("/api/books/:id", (req, res) => {
  const { books } = loadBooks();
  const book = books.find((b) => String(b.id) === req.params.id);
  if (!book) return res.status(404).json({ error: "Book not found." });
  res.json(book);
});

app.get("/api/resources", (req, res) => res.json(curriculum.resources));
app.get("/api/words", (req, res) => res.json(curriculum.words));
app.get("/api/roadmap", (req, res) => res.json(curriculum.roadmap));

/* AI tutor via Kilo gateway (OpenAI-compatible). NO KEY NEEDED by
   default: Kilo's gateway docs allow unauthenticated access for free
   models only (200 requests/hour per IP), verified live 2026-12-17
   with model kilo-auto/free and no Authorization header. So AI works
   immediately after deploy and survives Render disk wipes. Optional
   upgrade: admin pastes own Kilo key in Admin -> AI Tutor (stored in
   DATA_DIR/secrets.json, mode 0600, masked, never in repo) or env
   KILO_API_KEY; a saved key is then used instead of anonymous.
   Free models may train on prompts (Kilo catalog), so the system
   prompt forbids personal-data requests and questions are study-only. */
const aiSecrets = () => {
  const s = readStore("secrets.json", {});
  return s && typeof s === "object" && !Array.isArray(s) ? s : {};
};
const kiloConfig = () => {
  const stored = aiSecrets();
  const envKey = process.env.KILO_API_KEY || "";
  const storedKey = typeof stored.kiloApiKey === "string" ? stored.kiloApiKey : "";
  const key = envKey || storedKey;
  let model = process.env.KILO_MODEL || stored.kiloModel || "kilo-auto/free";
  const isFreeModel = model === "kilo-auto/free" || model.includes(":free") || model.endsWith("-free");
  if (!key && !isFreeModel) model = "kilo-auto/free"; // anonymous lane is free-models only
  return {
    key,
    source: envKey ? "env" : storedKey ? "admin" : "anonymous-free",
    model,
  };
};
const maskedKey = (key) => (key ? `••••${key.slice(-4)}` : "");
const kiloBase = () => (process.env.KILO_BASE_URL || "https://api.kilo.ai/api/gateway").replace(/\/$/, "");
/* One Kilo chat call. Returns {ok, status, answer, model} or
   {ok:false, status, error} with the EXACT upstream error text (title +
   message, key never included) so Admin -> Test shows the real reason
   instead of a generic failure. */
async function callKilo(messages, maxTokens = 1500) {
  const { key, model, source } = kiloConfig();
  const started = Date.now();
  /* kilo-auto/free sometimes routes to a slow reasoning model that
     hangs past 60s (seen live 2026-12-17). Fast free models answer in
     seconds, so try a short fallback chain; first real answer wins. */
  const fastFree = ["upstage/solar-mini-4-5-free", "nvidia/nemotron-3.5-lightning:free"];
  const chain = [...new Set(key ? [model, ...fastFree, "kilo-auto/free"]
    : [...fastFree, model, "kilo-auto/free"])];
  let lastError = "AI tutor service error.";
  let lastStatus = 0;
  for (const m of chain) {
    try {
      const r = await fetch(`${kiloBase()}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model: m, max_tokens: Math.max(maxTokens, 800), messages }),
        signal: AbortSignal.timeout(40000),
      });
      const data = await r.json().catch(() => ({}));
      lastStatus = r.status;
      if (!r.ok) {
        const e = data?.error || {};
        const exact = [e.title, e.message || e.detail || data?.message].filter(Boolean).join(": ")
          || JSON.stringify(data).slice(0, 300);
        lastError = `Kilo returned HTTP ${r.status}: ${exact}`;
        continue;
      }
      const answer = data?.choices?.[0]?.message?.content;
      if (!answer) { lastError = "Kilo returned HTTP 200 but an empty answer."; continue; }
      return { ok: true, status: r.status, configured: true, source, answer,
        model: data.model || m, latencyMs: Date.now() - started };
    } catch (err) {
      const timedOut = err?.name === "TimeoutError" || err?.name === "AbortError";
      lastStatus = 0;
      lastError = timedOut ? `Kilo model ${m} did not answer within 40s.`
        : `Could not reach Kilo (${kiloBase()}): ${err?.cause?.code || err?.message || "network error"}`;
    }
  }
  return { ok: false, status: lastStatus, configured: true, source, model,
    latencyMs: Date.now() - started, error: lastError };
}
app.get("/api/admin/ai-settings", requireRole("admin"), (req, res) => {
  const c = kiloConfig();
  res.json({ configured: true, keySaved: Boolean(c.key), source: c.source, maskedKey: maskedKey(c.key), model: c.model });
});
app.put("/api/admin/ai-settings", requireRole("admin"), (req, res) => {
  const body = req.body || {};
  const stored = aiSecrets();
  if (body.kiloApiKey !== undefined) {
    const key = String(body.kiloApiKey || "").trim();
    if (key && (key.length < 10 || key.length > 500 || /\s/.test(key))) {
      return res.status(400).json({ error: "That does not look like a Kilo API key. Paste the full key with no spaces." });
    }
    if (key) stored.kiloApiKey = key; else delete stored.kiloApiKey;
  }
  if (body.kiloModel !== undefined) {
    const model = String(body.kiloModel || "").trim().slice(0, 120);
    if (model) stored.kiloModel = model; else delete stored.kiloModel;
  }
  try { writeStore("secrets.json", stored); }
  catch { return res.status(500).json({ error: "Could not save. Try again." }); }
  const c = kiloConfig();
  res.json({ ok: true, configured: true, keySaved: Boolean(c.key), source: c.source, maskedKey: maskedKey(c.key), model: c.model });
});
/* Admin-only live check: sends one tiny question to Kilo with the saved
   key/model and reports the exact result. Always HTTP 200 with ok true/
   false so the Admin screen can show the precise error. Students get 403
   via requireRole, signed-out 401. */
app.post("/api/admin/ai-settings/test", requireRole("admin"), async (req, res) => {
  const c = kiloConfig();
  const r = await callKilo([{ role: "user", content: "Reply in one short sentence: what is 2+2?" }], 800);
  res.json({ ok: r.ok, configured: r.configured, source: c.source, maskedKey: maskedKey(c.key),
    model: r.model, upstreamStatus: r.status, latencyMs: r.latencyMs ?? null,
    ...(r.ok ? { answer: String(r.answer).slice(0, 300) } : { error: r.error }) });
});
const aiTutorHits = new Map();
app.post("/api/ai-tutor", requireAuth, async (req, res) => {
  const question = String(req.body?.question || "").trim().slice(0, 1000);
  if (!question) return res.status(400).json({ error: "Ask a question first." });
  const now = Date.now();
  const hits = (aiTutorHits.get(req.user.id) || []).filter((t) => now - t < 3600_000);
  if (hits.length >= 20) return res.status(429).json({ error: "AI tutor limit reached for this hour. Try again later." });
  hits.push(now); aiTutorHits.set(req.user.id, hits);
  const cls = req.body?.classLevel || req.user.classLevel || "";
  const subject = String(req.body?.subject || "").slice(0, 60);
  const r = await callKilo([
    { role: "system", content: `You are the AI tutor inside The Success Squad, a free CBSE Classes 1-10 platform. You are an AI, NOT Abhishek Sir; never claim to be him. Student class: ${cls || "unknown"}. Subject: ${subject || "general"}. Explain step by step in simple English suitable for that class, with one small example and a quick check question at the end. Stay on school study topics; politely redirect anything else. No personal data requests.` },
    { role: "user", content: question },
  ]);
  if (!r.ok) {
    if (r.status === 429) return res.status(429).json({ error: "AI tutor is busy right now (free limit for this hour). Try again in a little while, or use the prepared topic help below.", configured: true });
    const isAdminUser = req.user.role === "admin";
    return res.status(502).json({ error: isAdminUser ? r.error : "AI tutor service error. Try again shortly.", detail: r.status || undefined });
  }
  res.json({ answer: r.answer, model: r.model, ai: true, note: "AI-generated answer, not from Abhishek Sir. Check important answers with your teacher/book." });
});
app.get("/api/tutor", (req, res) => {
  res.json({ demo: true, note: "Prepared demo topics only. No AI API is connected yet; answers are not from Abhishek Sir.", topics: curriculum.tutorTopics.map((t) => t.title) });
});
app.post("/api/tutor", (req, res) => {
  const ask = String(req.body?.question || "").toLowerCase();
  const topic = curriculum.tutorTopics.find((t) => t.keys.some((k) => ask.includes(k.toLowerCase())));
  if (!topic) {
    return res.json({ demo: true, found: false, steps: ["This demo answers only a few prepared topics so far: fractions, photosynthesis, English tenses, percentages. Try one of those."] });
  }
  res.json({ demo: true, found: true, title: topic.title, steps: topic.en });
});

app.get("/api/doubts", (req, res) => res.json(doubts));
app.post("/api/doubts", (req, res) => {
  const { name, class: cls, subject, question } = req.body || {};
  if (!question || !String(question).trim()) return res.status(400).json({ error: "Question is required." });
  if (subject && !notExcluded(subject)) return res.status(400).json({ error: "That subject is not offered here." });
  const entry = {
    id: `d${Date.now()}`,
    name: String(name || "Student").slice(0, 60),
    class: cls ? Number(cls) : null,
    subject: String(subject || "").slice(0, 60),
    question: String(question).slice(0, 1000),
    status: "Waiting for teacher review",
    createdAt: new Date().toISOString(),
  };
  doubts = [entry, ...doubts].slice(0, 500);
  try { writeFileSync(doubtsPath, JSON.stringify(doubts, null, 1)); } catch { /* in-memory only */ }
  res.status(201).json(entry);
});

app.get("/api/stats", (req, res) => {
  const { papers, origin } = loadPapers();
  res.json({
    questions: questions.length,
    chapters: ALL_CHAPTERS.length,
    resources: curriculum.resources.length,
    papers: papers.length,
    papersOrigin: origin,
    books: loadBooks().books.length,
    users: users.length,
    doubtsWaiting: doubts.length,
    subjects: [...new Set(Object.values(curriculum.subjectsByClass).flat())].length,
    subjectSlots: Object.values(curriculum.subjectsByClass).reduce((n, ss) => n + ss.length, 0),
  });
});

// Unknown API routes answer JSON 404 (registered after every API module,
// including the optional YouTube/live mounts above).
app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

// Public WEBSITE at root / (app/public-site/) — deliberately separate
// from the APP at /app/ (2026-12-15, Heitik: "website different and the
// app one different"). Desktop-first marketing site; login/signup and
// "open app" buttons link into /app/. Same server, same account.
const publicSiteIndex = () => path.join(publicSiteDir, "index.html");
app.use(express.static(publicSiteDir, { index: false, maxAge: "1h" }));

// Expo web export (mobile app) at /app, when ../mobile/dist exists.
// The export is built with experiments.baseUrl "/app" so its asset URLs
// are /app/_expo/... — without that they resolve at the root and the SPA
// fallback returns HTML for the JS bundle (blank white screen).
// Checked lazily per request so a later mobile build is picked up
// without restarting the API.
const mobileIndex = () => path.join(mobileDistDir, "index.html");
let mobileStatic = null;
app.use("/app", (req, res, next) => {
  if (!existsSync(mobileIndex())) return next();
  if (!mobileStatic) mobileStatic = express.static(mobileDistDir);
  mobileStatic(req, res, () => {
    if (req.method === "GET" && !path.extname(req.path)) {
      return res.sendFile(mobileIndex());
    }
    next();
  });
});

// Rescue mounts for browsers holding a pre-baseUrl cached index.html,
// which requests the bundle from /_expo/... at the root.
app.use("/_expo", (req, res, next) => {
  if (!existsSync(mobileIndex())) return next();
  if (!mobileStatic) mobileStatic = express.static(mobileDistDir);
  req.url = "/_expo" + req.url;
  mobileStatic(req, res, next);
});
// Legacy service-worker trap: an old root-scoped SW may poll /sw.js;
// serving website HTML there breaks its update. Serve a kill-switch SW
// that clears caches and unregisters itself. Real app SW is /app/sw.js.
app.get("/sw.js", (req, res) => {
  res.setHeader("Content-Type", "application/javascript");
  res.setHeader("Cache-Control", "no-cache");
  res.send("self.addEventListener('install',()=>self.skipWaiting());" +
    "self.addEventListener('activate',e=>{e.waitUntil((async()=>{" +
    "for(const k of await caches.keys()) await caches.delete(k);" +
    "await self.registration.unregister();" +
    "for(const c of await self.clients.matchAll()) c.navigate(c.url);})());});");
});
app.get("/favicon.ico", (req, res, next) => {
  const icon = path.join(mobileDistDir, "favicon.ico");
  if (existsSync(icon)) return res.sendFile(icon);
  next();
});

// Root and unknown non-API paths serve the public website (never a
// redirect into the app). /app SPA fallback is handled above.
app.get(/^(?!\/api).*/, (req, res) => {
  if (/\.[a-z0-9]{2,5}$/i.test(req.path)) return res.status(404).send("Not found.");
  if (existsSync(publicSiteIndex())) return res.sendFile(publicSiteIndex());
  if (existsSync(mobileIndex())) return res.redirect(302, "/app/");
  res.status(503).send("Website not built yet.");
});

const server = app.listen(PORT, () => console.log(
  `The Success Squad server on http://localhost:${PORT} ` +
  `(questions: ${questions.length}, books: ${loadBooks().books.length}, users: ${users.length}, dataDir: ${stateDir})`
));
// Graceful shutdown so hosts (Render/Fly) can redeploy without dropping
// in-flight requests or corrupting JSON state writes.
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    console.log(`${signal} received, closing server…`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 10_000).unref();
  });
}
