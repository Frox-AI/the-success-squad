// Platform APIs: roles/admin, announcements, assignments, timetable,
// leaderboard, notifications, community, settings.
//
// Registered from index.js via registerPlatform(app, ctx). Auth itself
// (register/login/JWT/users store) stays in index.js; ctx supplies
// requireAuth / requireRole / getUsers / saveUsers / publicUser and the
// content counters, so this module never duplicates credential logic.
//
// All state is JSON under DATA_DIR via stores.js, read fresh per request
// and written atomically, so the YouTube/live modules can share
// settings.json (and drop in a live-sessions store) without conflicts.
import { randomUUID } from "node:crypto";
import { readStore, writeStore, storeExists } from "./stores.js";

const nowIso = () => new Date().toISOString();
const cleanStr = (v, max) => String(v ?? "").trim().slice(0, max);
const ROLES = ["student", "teacher", "admin"];

/* ---------------- content filter (community) --------------------------- */
// Basic, deliberately conservative: whole-word profanity, link spam,
// shouting/repetition. This is a first line for a kids' platform, not a
// substitute for the teacher moderation queue (reports + delete/pin).
const PROFANITY = [
  "fuck", "fucking", "shit", "bitch", "bastard", "asshole", "dick",
  "pussy", "whore", "slut", "motherfucker", "fucker", "bullshit",
  "chutiya", "madarchod", "bhenchod", "behenchod", "gaandu", "gandu",
  "randi", "harami", "kamina", "saala", "sala", "kutte", "bhosdike",
];
const PROFANITY_RE = new RegExp(`\\b(${PROFANITY.join("|")})\\b`, "i");
function contentProblem(text) {
  if (PROFANITY_RE.test(text)) return "Please keep it kind and clean — that message was not posted.";
  const urls = text.match(/https?:\/\/|www\./gi) || [];
  if (urls.length > 2) return "Too many links — that looks like spam, so it was not posted.";
  if (/(.)\1{9,}/.test(text)) return "That looks like spam, so it was not posted.";
  const letters = text.replace(/[^a-z]/gi, "");
  if (letters.length > 40 && letters === letters.toUpperCase()) {
    return "Please don't shout in all caps — rewrite it in normal case.";
  }
  if (/\b(free money|earn money fast|click here|buy now|whatsapp me|telegram)\b/i.test(text)) {
    return "That looks like spam, so it was not posted.";
  }
  return null;
}

/* ---------------- store shapes ----------------------------------------- */
const emptyCommunity = () => ({ seededAt: null, posts: [], reports: [] });
const emptyItems = () => ({ items: [] });
const emptyTimetable = () => ({ byClass: {} });
const emptySettings = () => ({
  channelUrl: "", channelId: "", channelTitle: "", youtubeStreamKey: "",
  supportEmail: "", supportPhone: "",
});

function loadCommunity() {
  const store = readStore("community", emptyCommunity);
  if (!store || typeof store !== "object" || Array.isArray(store)) return emptyCommunity();
  if (!Array.isArray(store.posts)) store.posts = [];
  if (!Array.isArray(store.reports)) store.reports = [];
  return store;
}
function loadItems(name) {
  const store = readStore(name, emptyItems);
  if (Array.isArray(store)) return { items: store };
  if (!store || typeof store !== "object" || !Array.isArray(store.items)) return emptyItems();
  return store;
}
function loadTimetable() {
  const store = readStore("timetable", emptyTimetable);
  if (!store || typeof store !== "object" || !store.byClass || typeof store.byClass !== "object") {
    return emptyTimetable();
  }
  return store;
}
function loadSettings() {
  const store = readStore("settings", emptySettings);
  return { ...emptySettings(), ...(store && typeof store === "object" ? store : {}) };
}
const publicSettings = (s) => ({
  channelUrl: s.channelUrl || "",
  channelId: s.channelId || "",
  channelTitle: s.channelTitle || "",
  // The stream key itself is NEVER returned — only whether one is set.
  youtubeStreamKeySet: Boolean(s.youtubeStreamKey),
  supportEmail: s.supportEmail || "",
  supportPhone: s.supportPhone || "",
});

/** Live sessions from live.js, if that module/store has landed yet. */
function loadLiveSessions() {
  for (const name of ["live-sessions.json", "live.json", "livesessions.json"]) {
    if (!storeExists(name)) continue;
    const parsed = readStore(name, null);
    const arr = Array.isArray(parsed)
      ? parsed
      : parsed?.sessions || parsed?.items || parsed?.liveSessions || null;
    if (Array.isArray(arr)) return { present: true, sessions: arr };
    return { present: true, sessions: [] };
  }
  return { present: false, sessions: [] };
}
const liveStart = (s) =>
  s.startsAt || s.scheduledAt || s.startTime || s.startAt || s.date || s.createdAt || null;

/* ---------------- community seeding ------------------------------------ */
// Three welcome posts by the "Success Squad" system author (not a user
// account — there is deliberately no demo/second account). Seeded once:
// the seededAt flag stops them coming back if a teacher deletes them.
function seedCommunityIfEmpty() {
  const store = loadCommunity();
  if (store.seededAt || store.posts.length > 0) return;
  const base = Date.now();
  const welcome = [
    {
      text: "Welcome to The Success Squad community! Ask doubts, share study tips, and help each other out. Be kind — teachers moderate this space.",
      classLevel: null, subject: "General", pinned: true,
    },
    {
      text: "How to get the most from the app: pick your class, read the chapter, practise questions, then check the sample papers. Small daily steps beat last-minute cramming.",
      classLevel: null, subject: "General", pinned: false,
    },
    {
      text: "Stuck on a question? Post it here with your class and subject so classmates and teachers can find it fast.",
      classLevel: null, subject: "General", pinned: false,
    },
  ];
  store.posts = welcome.map((w, i) => ({
    id: randomUUID(),
    text: w.text,
    classLevel: w.classLevel,
    subject: w.subject,
    authorId: "system",
    authorName: "Success Squad",
    authorRole: "system",
    pinned: w.pinned,
    likes: [],
    comments: [],
    createdAt: new Date(base - (welcome.length - i) * 60_000).toISOString(),
    updatedAt: new Date(base - (welcome.length - i) * 60_000).toISOString(),
  }));
  store.seededAt = nowIso();
  writeStore("community", store);
}

export function registerPlatform(app, ctx) {
  const {
    requireAuth, requireRole, getUsers, saveUsers, publicUser,
    notExcluded, validClassLevel, contentCounts,
  } = ctx;
  const teacherPlus = requireRole("teacher", "admin");
  const adminOnly = requireRole("admin");

  seedCommunityIfEmpty();

  const authorFields = (user) => ({
    authorId: user.id, authorName: user.name, authorRole: user.role || "student",
  });
  const validSubject = (res, subject) => {
    if (subject && !notExcluded(subject)) {
      res.status(400).json({ error: "That subject is not offered here." });
      return false;
    }
    return true;
  };
  const parseClassLevel = (v, { required = false } = {}) => {
    if (v === null || v === undefined || v === "") return required ? undefined : null;
    if (!validClassLevel(v)) return undefined;
    return Number(v);
  };

  /* ================= admin: stats + users ============================== */
  app.get("/api/admin/stats", teacherPlus, (req, res) => {
    const users = getUsers();
    const byRole = { student: 0, teacher: 0, admin: 0 };
    let disabled = 0;
    for (const u of users) {
      if (byRole[u.role] !== undefined) byRole[u.role]++;
      else byRole.student++;
      if (u.disabled) disabled++;
    }
    const community = loadCommunity();
    const live = loadLiveSessions();
    const counts = contentCounts();
    res.json({
      users: { total: users.length, byRole, disabled },
      posts: community.posts.length,
      comments: community.posts.reduce((n, p) => n + (p.comments?.length || 0), 0),
      reports: community.reports.filter((r) => r.status !== "resolved").length,
      announcements: loadItems("announcements").items.length,
      assignments: loadItems("assignments").items.length,
      // Count when the live module is mounted or its store exists;
      // null only when live classes genuinely aren't part of this server.
      liveSessions: live.present || ctx.liveModuleMounted ? live.sessions.length : null,
      liveSessionsPresent: Boolean(live.present || ctx.liveModuleMounted),
      content: counts,
      // Flat duplicates for simple dashboard clients.
      questions: counts.questions, papers: counts.papers,
      books: counts.books, chapters: counts.chapters,
    });
  });

  app.get("/api/admin/users", adminOnly, (req, res) => {
    let items = getUsers().map(publicUser);
    if (req.query.role) items = items.filter((u) => u.role === req.query.role);
    if (req.query.q) {
      const q = String(req.query.q).toLowerCase();
      items = items.filter((u) => `${u.name} ${u.email}`.toLowerCase().includes(q));
    }
    items.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    res.json({ items, total: items.length });
  });

  app.patch("/api/admin/users/:id", adminOnly, (req, res) => {
    const target = getUsers().find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: "User not found." });
    const { role, disabled } = req.body || {};
    if (role !== undefined) {
      if (!ROLES.includes(role)) {
        return res.status(400).json({ error: `Role must be one of: ${ROLES.join(", ")}.` });
      }
      if (target.id === req.user.id && role !== "admin") {
        return res.status(400).json({ error: "You cannot demote yourself." });
      }
      target.role = role;
    }
    if (disabled !== undefined) {
      if (typeof disabled !== "boolean") {
        return res.status(400).json({ error: "disabled must be true or false." });
      }
      if (target.id === req.user.id && disabled) {
        return res.status(400).json({ error: "You cannot disable yourself." });
      }
      target.disabled = disabled;
    }
    try { saveUsers(); } catch { return res.status(500).json({ error: "Could not save. Try again." }); }
    res.json({ user: publicUser(target) });
  });

  /* ================= announcements ===================================== */
  const publicAnnouncement = (a) => ({ ...a, text: a.body });
  app.get("/api/announcements", requireAuth, (req, res) => {
    let items = loadItems("announcements").items;
    if (req.query.class) {
      const cls = Number(req.query.class);
      items = items.filter((a) => a.classLevel == null || a.classLevel === cls);
    }
    items = [...items].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ items: items.map(publicAnnouncement), total: items.length });
  });

  app.post("/api/admin/announcements", teacherPlus, (req, res) => {
    const title = cleanStr(req.body?.title, 160);
    const body = cleanStr(req.body?.body ?? req.body?.text, 2000);
    const classLevel = parseClassLevel(req.body?.classLevel ?? req.body?.class);
    if (!title) return res.status(400).json({ error: "Title is required." });
    if (!body) return res.status(400).json({ error: "Announcement text is required." });
    if (classLevel === undefined) return res.status(400).json({ error: "Class must be between 1 and 10." });
    const store = loadItems("announcements");
    const item = {
      id: randomUUID(), title, body, classLevel,
      ...authorFields(req.user), createdAt: nowIso(), updatedAt: nowIso(),
    };
    store.items = [item, ...store.items].slice(0, 500);
    writeStore("announcements", store);
    res.status(201).json({ item: publicAnnouncement(item) });
  });

  app.patch("/api/admin/announcements/:id", teacherPlus, (req, res) => {
    const store = loadItems("announcements");
    const item = store.items.find((a) => a.id === req.params.id);
    if (!item) return res.status(404).json({ error: "Announcement not found." });
    if (req.body?.title !== undefined) {
      const title = cleanStr(req.body.title, 160);
      if (!title) return res.status(400).json({ error: "Title cannot be empty." });
      item.title = title;
    }
    const bodyIn = req.body?.body ?? req.body?.text;
    if (bodyIn !== undefined) {
      const body = cleanStr(bodyIn, 2000);
      if (!body) return res.status(400).json({ error: "Announcement text cannot be empty." });
      item.body = body;
    }
    if (req.body?.classLevel !== undefined || req.body?.class !== undefined) {
      const classLevel = parseClassLevel(req.body?.classLevel ?? req.body?.class);
      if (classLevel === undefined) return res.status(400).json({ error: "Class must be between 1 and 10." });
      item.classLevel = classLevel;
    }
    item.updatedAt = nowIso();
    writeStore("announcements", store);
    res.json({ item: publicAnnouncement(item) });
  });

  app.delete("/api/admin/announcements/:id", teacherPlus, (req, res) => {
    const store = loadItems("announcements");
    const next = store.items.filter((a) => a.id !== req.params.id);
    if (next.length === store.items.length) return res.status(404).json({ error: "Announcement not found." });
    store.items = next;
    writeStore("announcements", store);
    res.json({ ok: true, total: next.length });
  });

  /* ================= assignments ======================================= */
  const publicAssignment = (a, userId) => {
    const { doneBy = [], ...rest } = a;
    return { ...rest, myDone: doneBy.includes(userId), doneCount: doneBy.length };
  };
  app.get("/api/assignments", requireAuth, (req, res) => {
    let items = loadItems("assignments").items;
    if (req.query.class) items = items.filter((a) => a.classLevel === Number(req.query.class));
    if (req.query.subject) {
      items = items.filter((a) => a.subject.toLowerCase() === String(req.query.subject).toLowerCase());
    }
    items = [...items].sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
    res.json({ items: items.map((a) => publicAssignment(a, req.user.id)), total: items.length });
  });

  app.post("/api/admin/assignments", teacherPlus, (req, res) => {
    const title = cleanStr(req.body?.title, 160);
    const description = cleanStr(req.body?.description, 2000);
    const subject = cleanStr(req.body?.subject, 80) || "General";
    const classLevel = parseClassLevel(req.body?.classLevel ?? req.body?.class, { required: true });
    const dueRaw = cleanStr(req.body?.dueDate, 40);
    const due = dueRaw ? new Date(dueRaw) : null;
    if (!title) return res.status(400).json({ error: "Title is required." });
    if (classLevel === undefined || classLevel === null) {
      return res.status(400).json({ error: "Class (1-10) is required." });
    }
    if (!validSubject(res, subject)) return;
    if (!due || Number.isNaN(due.getTime())) {
      return res.status(400).json({ error: "A valid dueDate is required." });
    }
    const store = loadItems("assignments");
    const item = {
      id: randomUUID(), title, description, classLevel, subject,
      dueDate: due.toISOString(), doneBy: [],
      ...authorFields(req.user), createdAt: nowIso(), updatedAt: nowIso(),
    };
    store.items = [item, ...store.items].slice(0, 1000);
    writeStore("assignments", store);
    res.status(201).json({ item: publicAssignment(item, req.user.id) });
  });

  // Delete is admin-only (teachers create; admin removes).
  app.delete("/api/admin/assignments/:id", adminOnly, (req, res) => {
    const store = loadItems("assignments");
    const next = store.items.filter((a) => a.id !== req.params.id);
    if (next.length === store.items.length) return res.status(404).json({ error: "Assignment not found." });
    store.items = next;
    writeStore("assignments", store);
    res.json({ ok: true, total: next.length });
  });

  app.post("/api/assignments/:id/done", requireAuth, (req, res) => {
    const store = loadItems("assignments");
    const item = store.items.find((a) => a.id === req.params.id);
    if (!item) return res.status(404).json({ error: "Assignment not found." });
    if (!Array.isArray(item.doneBy)) item.doneBy = [];
    // Explicit {done:true|false} wins; otherwise toggle.
    const want = typeof req.body?.done === "boolean" ? req.body.done : !item.doneBy.includes(req.user.id);
    item.doneBy = want
      ? [...new Set([...item.doneBy, req.user.id])]
      : item.doneBy.filter((id) => id !== req.user.id);
    item.updatedAt = nowIso();
    writeStore("assignments", store);
    res.json({ item: publicAssignment(item, req.user.id), myDone: want });
  });

  /* ================= timetable ========================================= */
  app.get("/api/timetable", requireAuth, (req, res) => {
    const store = loadTimetable();
    if (req.query.class) {
      const cls = Number(req.query.class);
      if (!Number.isInteger(cls) || cls < 1 || cls > 10) {
        return res.status(400).json({ error: "Class must be between 1 and 10." });
      }
      return res.json({ classLevel: cls, entries: store.byClass[String(cls)] || [] });
    }
    res.json({ byClass: store.byClass });
  });

  app.put("/api/admin/timetable", teacherPlus, (req, res) => {
    const classLevel = parseClassLevel(req.body?.classLevel ?? req.body?.class, { required: true });
    if (classLevel === undefined || classLevel === null) {
      return res.status(400).json({ error: "Class (1-10) is required." });
    }
    const raw = req.body?.entries;
    if (!Array.isArray(raw) || raw.length > 100) {
      return res.status(400).json({ error: "entries must be an array of at most 100 rows." });
    }
    const entries = [];
    for (const e of raw) {
      const day = cleanStr(e?.day, 20);
      const period = Number(e?.period);
      const subject = cleanStr(e?.subject, 80);
      const time = cleanStr(e?.time, 40);
      if (!day || !subject || !Number.isInteger(period) || period < 1 || period > 12) {
        return res.status(400).json({ error: "Each entry needs day, period (1-12) and subject." });
      }
      if (!validSubject(res, subject)) return;
      entries.push({ day, period, subject, time });
    }
    const store = loadTimetable();
    store.byClass[String(classLevel)] = entries;
    writeStore("timetable", store);
    res.json({ classLevel, entries });
  });

  /* ================= leaderboard ======================================= */
  // XP: correct answer 10, attempt 2, assignment done 20. Only students
  // who opted in (PATCH /api/auth/me {leaderboardOptIn:true}) are listed;
  // the caller always gets their own XP back in `me`.
  function xpByUser() {
    const progress = readStore("progress", {});
    const xp = new Map();
    const bump = (id, n) => xp.set(id, (xp.get(id) || 0) + n);
    if (progress && typeof progress === "object" && !Array.isArray(progress)) {
      for (const [userId, attempts] of Object.entries(progress)) {
        if (!Array.isArray(attempts)) continue;
        for (const a of attempts) bump(userId, a?.correct ? 10 : 2);
      }
    }
    for (const a of loadItems("assignments").items) {
      for (const userId of a.doneBy || []) bump(userId, 20);
    }
    return xp;
  }
  app.get("/api/leaderboard", requireAuth, (req, res) => {
    const xp = xpByUser();
    const rows = getUsers()
      .filter((u) => u.leaderboardOptIn && !u.disabled)
      .map((u) => ({
        userId: u.id, name: u.name, displayName: u.name,
        classLevel: u.classLevel ?? null, xp: xp.get(u.id) || 0,
      }))
      .sort((a, b) => b.xp - a.xp || a.name.localeCompare(b.name));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const items = rows.slice(0, limit).map((r, i) => ({ rank: i + 1, ...r }));
    const myRank = rows.findIndex((r) => r.userId === req.user.id);
    res.json({
      items, total: rows.length,
      me: {
        userId: req.user.id, name: req.user.name,
        xp: xp.get(req.user.id) || 0,
        leaderboardOptIn: Boolean(req.user.leaderboardOptIn),
        rank: myRank >= 0 ? myRank + 1 : null,
      },
    });
  });

  /* ================= notifications ===================================== */
  // Derived, not stored: announcements + assignments due within 7 days
  // (not yet done by me) + upcoming/live sessions if live.js store
  // exists. Read state is a per-user timestamp on the user record.
  app.get("/api/notifications", requireAuth, (req, res) => {
    const me = req.user;
    const items = [];
    for (const a of loadItems("announcements").items) {
      if (a.classLevel != null && me.classLevel != null && a.classLevel !== me.classLevel) continue;
      items.push({
        id: `announcement:${a.id}`, type: "announcement",
        title: a.title, body: a.body, classLevel: a.classLevel,
        createdAt: a.createdAt,
      });
    }
    const soon = Date.now() + 7 * 24 * 60 * 60 * 1000;
    for (const a of loadItems("assignments").items) {
      const due = Date.parse(a.dueDate);
      if (Number.isNaN(due) || due > soon) continue;
      if ((a.doneBy || []).includes(me.id)) continue;
      if (me.classLevel != null && a.classLevel !== me.classLevel) continue;
      items.push({
        id: `assignment:${a.id}`, type: "assignment",
        title: `Assignment due: ${a.title}`,
        body: `${a.subject} · Class ${a.classLevel} · due ${String(a.dueDate).slice(0, 10)}`,
        classLevel: a.classLevel, dueDate: a.dueDate, assignmentId: a.id,
        createdAt: a.createdAt,
      });
    }
    const live = loadLiveSessions();
    for (const s of live.sessions) {
      const start = liveStart(s);
      const t = start ? Date.parse(start) : NaN;
      const status = String(s.status || "").toLowerCase();
      const isLive = status === "live" || status === "ongoing";
      if (!isLive && !Number.isNaN(t) && (t < Date.now() - 60 * 60 * 1000 || t > soon)) continue;
      if (status === "cancelled" || status === "ended" || status === "completed") continue;
      items.push({
        id: `live:${s.id || s.title || start}`, type: "live",
        title: isLive ? `Live now: ${s.title || "Live class"}` : `Live class: ${s.title || "Live class"}`,
        body: [s.subject, s.classLevel ? `Class ${s.classLevel}` : "", start ? String(start).slice(0, 16).replace("T", " ") : ""]
          .filter(Boolean).join(" · "),
        classLevel: s.classLevel ?? s.class ?? null,
        startsAt: start, status: s.status || null,
        createdAt: s.createdAt || start || nowIso(),
      });
    }
    items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    const readAt = me.notificationsReadAt ? Date.parse(me.notificationsReadAt) : 0;
    const withRead = items.map((n) => ({ ...n, read: Date.parse(n.createdAt) <= readAt }));
    res.json({
      items: withRead.slice(0, 100), total: withRead.length,
      unreadCount: withRead.filter((n) => !n.read).length,
    });
  });

  app.post("/api/notifications/read", requireAuth, (req, res) => {
    req.user.notificationsReadAt = nowIso();
    try { saveUsers(); } catch { return res.status(500).json({ error: "Could not save. Try again." }); }
    res.json({ ok: true, unreadCount: 0, readAt: req.user.notificationsReadAt });
  });

  /* ================= settings ========================================== */
  app.get("/api/settings", requireAuth, (req, res) => {
    res.json(publicSettings(loadSettings()));
  });

  app.put("/api/admin/settings", adminOnly, (req, res) => {
    const store = loadSettings();
    const { channelUrl, channelId, channelTitle, youtubeStreamKey, supportEmail, supportPhone } = req.body || {};
    if (supportEmail !== undefined) {
      const email = cleanStr(supportEmail, 200);
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return res.status(400).json({ error: "supportEmail must be a valid email address." });
      }
      store.supportEmail = email;
    }
    if (supportPhone !== undefined) store.supportPhone = cleanStr(supportPhone, 40);
    if (channelUrl !== undefined) {
      const url = cleanStr(channelUrl, 500);
      if (url) {
        let parsed;
        try { parsed = new URL(url); } catch { return res.status(400).json({ error: "channelUrl must be a valid URL." }); }
        if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
          return res.status(400).json({ error: "channelUrl must be an http(s) URL." });
        }
        // Derive the channel id from a /channel/UC… URL when not given.
        const m = /\/channel\/(UC[\w-]{10,})/.exec(parsed.pathname);
        if (m && channelId === undefined) store.channelId = m[1];
      }
      store.channelUrl = url;
    }
    if (channelId !== undefined) store.channelId = cleanStr(channelId, 100);
    if (channelTitle !== undefined) store.channelTitle = cleanStr(channelTitle, 160);
    if (youtubeStreamKey !== undefined) {
      // Empty string clears the key. Stored server-side only (0600 file),
      // never echoed back — responses carry youtubeStreamKeySet only.
      store.youtubeStreamKey = cleanStr(youtubeStreamKey, 200);
    }
    store.updatedAt = nowIso();
    writeStore("settings", store);
    res.json(publicSettings(store));
  });

  /* ================= community ========================================= */
  const publicPost = (p, user) => ({
    id: p.id, text: p.text, classLevel: p.classLevel ?? null,
    subject: p.subject || "General",
    authorId: p.authorId, authorName: p.authorName, authorRole: p.authorRole,
    author: { id: p.authorId, name: p.authorName, role: p.authorRole },
    pinned: Boolean(p.pinned),
    likeCount: (p.likes || []).length,
    commentCount: (p.comments || []).length,
    myLike: (p.likes || []).includes(user.id),
    ...(user.role === "teacher" || user.role === "admin"
      ? { reportCount: loadCommunity().reports.filter((r) => r.postId === p.id && r.status !== "resolved").length }
      : {}),
    createdAt: p.createdAt, updatedAt: p.updatedAt || p.createdAt,
  });
  const publicComment = (c) => ({
    id: c.id, postId: c.postId, text: c.text,
    authorId: c.authorId, authorName: c.authorName, authorRole: c.authorRole,
    author: { id: c.authorId, name: c.authorName, role: c.authorRole },
    createdAt: c.createdAt,
  });

  app.get("/api/community/posts", requireAuth, (req, res) => {
    let posts = loadCommunity().posts;
    if (req.query.class) posts = posts.filter((p) => p.classLevel === Number(req.query.class));
    if (req.query.subject) {
      posts = posts.filter((p) => (p.subject || "").toLowerCase() === String(req.query.subject).toLowerCase());
    }
    if (req.query.q) {
      const q = String(req.query.q).toLowerCase();
      posts = posts.filter((p) => `${p.text} ${p.subject} ${p.authorName}`.toLowerCase().includes(q));
    }
    posts = [...posts].sort((a, b) =>
      Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
      String(b.createdAt).localeCompare(String(a.createdAt)));
    const total = posts.length;
    const page = Math.max(1, Number(req.query.page) || 1);
    const per = Math.min(50, Math.max(1, Number(req.query.per) || 20));
    res.json({
      total, page, per, pages: Math.ceil(total / per),
      items: posts.slice((page - 1) * per, page * per).map((p) => publicPost(p, req.user)),
    });
  });

  app.post("/api/community/posts", requireAuth, (req, res) => {
    const text = cleanStr(req.body?.text, 1000);
    const subject = cleanStr(req.body?.subject, 80) || "General";
    const classLevel = parseClassLevel(req.body?.classLevel ?? req.body?.class);
    if (text.length < 2) return res.status(400).json({ error: "Write something first." });
    if (String(req.body?.text || "").length > 1000) {
      return res.status(400).json({ error: "Posts are capped at 1000 characters." });
    }
    if (classLevel === undefined) return res.status(400).json({ error: "Class must be between 1 and 10." });
    if (!validSubject(res, subject)) return;
    const problem = contentProblem(text);
    if (problem) return res.status(400).json({ error: problem });
    const store = loadCommunity();
    const hourAgo = Date.now() - 60 * 60 * 1000;
    const recent = store.posts.filter(
      (p) => p.authorId === req.user.id && Date.parse(p.createdAt) > hourAgo).length;
    if (recent >= 10) {
      return res.status(429).json({ error: "You have posted a lot this hour. Take a break and try again later." });
    }
    const post = {
      id: randomUUID(), text, classLevel, subject,
      ...authorFields(req.user), pinned: false, likes: [], comments: [],
      createdAt: nowIso(), updatedAt: nowIso(),
    };
    store.posts = [post, ...store.posts].slice(0, 5000);
    writeStore("community", store);
    res.status(201).json({ item: publicPost(post, req.user) });
  });

  app.post("/api/community/posts/:id/like", requireAuth, (req, res) => {
    const store = loadCommunity();
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: "Post not found." });
    if (!Array.isArray(post.likes)) post.likes = [];
    const liked = !post.likes.includes(req.user.id);
    post.likes = liked
      ? [...post.likes, req.user.id]
      : post.likes.filter((id) => id !== req.user.id);
    writeStore("community", store);
    res.json({ ok: true, liked, myLike: liked, likeCount: post.likes.length });
  });

  app.get("/api/community/posts/:id/comments", requireAuth, (req, res) => {
    const post = loadCommunity().posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: "Post not found." });
    const items = [...(post.comments || [])]
      .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
      .map(publicComment);
    res.json({ items, total: items.length });
  });

  app.post("/api/community/posts/:id/comments", requireAuth, (req, res) => {
    const text = cleanStr(req.body?.text, 500);
    if (text.length < 1) return res.status(400).json({ error: "Write something first." });
    if (String(req.body?.text || "").length > 500) {
      return res.status(400).json({ error: "Comments are capped at 500 characters." });
    }
    const problem = contentProblem(text);
    if (problem) return res.status(400).json({ error: problem });
    const store = loadCommunity();
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: "Post not found." });
    if (!Array.isArray(post.comments)) post.comments = [];
    const hourAgo = Date.now() - 60 * 60 * 1000;
    const recent = store.posts.reduce((n, p) => n + (p.comments || []).filter(
      (c) => c.authorId === req.user.id && Date.parse(c.createdAt) > hourAgo).length, 0);
    if (recent >= 30) {
      return res.status(429).json({ error: "You have commented a lot this hour. Take a break and try again later." });
    }
    const comment = {
      id: randomUUID(), postId: post.id, text,
      ...authorFields(req.user), createdAt: nowIso(),
    };
    post.comments.push(comment);
    writeStore("community", store);
    res.status(201).json({ item: publicComment(comment), commentCount: post.comments.length });
  });

  app.post("/api/community/posts/:id/report", requireAuth, (req, res) => {
    const reason = cleanStr(req.body?.reason, 300);
    if (!reason) return res.status(400).json({ error: "Tell us why you are reporting this post." });
    const store = loadCommunity();
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: "Post not found." });
    const existing = store.reports.find(
      (r) => r.postId === post.id && r.reporterId === req.user.id && r.status !== "resolved");
    if (existing) return res.json({ ok: true, duplicate: true, item: existing });
    const report = {
      id: randomUUID(), postId: post.id,
      postText: post.text.slice(0, 300), postAuthorName: post.authorName,
      reporterId: req.user.id, reporterName: req.user.name,
      reason, status: "open", createdAt: nowIso(),
    };
    store.reports = [report, ...store.reports].slice(0, 2000);
    writeStore("community", store);
    res.status(201).json({ ok: true, item: report });
  });

  /* ---- moderation (teacher+) ---- */
  app.post("/api/admin/community/posts/:id/pin", teacherPlus, (req, res) => {
    const store = loadCommunity();
    const post = store.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: "Post not found." });
    post.pinned = typeof req.body?.pinned === "boolean" ? req.body.pinned : !post.pinned;
    post.updatedAt = nowIso();
    writeStore("community", store);
    res.json({ item: publicPost(post, req.user) });
  });

  app.delete("/api/admin/community/posts/:id", teacherPlus, (req, res) => {
    const store = loadCommunity();
    const next = store.posts.filter((p) => p.id !== req.params.id);
    if (next.length === store.posts.length) return res.status(404).json({ error: "Post not found." });
    store.posts = next;
    store.reports = store.reports.map((r) =>
      r.postId === req.params.id ? { ...r, status: "resolved", resolvedAt: nowIso() } : r);
    writeStore("community", store);
    res.json({ ok: true, total: next.length });
  });

  app.delete("/api/admin/community/comments/:id", teacherPlus, (req, res) => {
    const store = loadCommunity();
    let removed = false;
    for (const post of store.posts) {
      const before = (post.comments || []).length;
      post.comments = (post.comments || []).filter((c) => c.id !== req.params.id);
      if (post.comments.length !== before) removed = true;
    }
    if (!removed) return res.status(404).json({ error: "Comment not found." });
    writeStore("community", store);
    res.json({ ok: true });
  });

  app.get("/api/admin/community/reports", teacherPlus, (req, res) => {
    let items = loadCommunity().reports;
    if (req.query.status) items = items.filter((r) => r.status === req.query.status);
    items = [...items].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({ items, total: items.length });
  });
}
