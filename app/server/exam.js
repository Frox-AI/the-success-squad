// Exam-mode APIs for The Success Squad (Wave 1, features+UX):
//
//   GET  /api/exam/papers?class=&subject=&type=&per=&page=
//        Official CBSE previous-year / sample papers only (source labels
//        containing "(official"), English only. Each sample paper is
//        paired with its official marking scheme when the index holds
//        the matching -MS file; previous-year papers honestly report
//        markingScheme: null when no scheme is indexed for them.
//   GET  /api/exam-plan            (auth) exam dates + syllabus checklist
//   PUT  /api/exam-plan            (auth) replace/merge-save the plan
//   POST /api/progress             (auth) client-shaped attempt record
//        (the mobile app posts {id, at, subject, chapter, correct,
//        source}; reader.js owns GET /api/progress + /attempt, this is
//        the compatible write alias so local attempts actually sync)
//   GET  /api/revision/weak        (auth) accuracy by subject/chapter
//        from synced attempts, weakest first (revision mode source).
//
// State: exam-plans.json {userId:{examDates, completedChapters,
// updatedAt}} and progress.json {userId:[attempts]} (shared with
// reader.js) under DATA_DIR via stores.js, read fresh per request.
import { randomUUID } from "node:crypto";
import { readStore, writeStore } from "./stores.js";

const cleanStr = (v, max) => String(v ?? "").trim().slice(0, max);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isValidDateStr = (v) => {
  if (!DATE_RE.test(String(v || ""))) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const istDate = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);

// Hindi-medium variants in the official index are titled in English but
// carry _hi / _hindi in the file name; marking schemes mislabelled as
// sample papers carry -MS. Neither may surface as an English paper.
const HINDI_FILE = /(_hi|_hindi|-hindi|hindi[-_])/i;
const MARKING_FILE = /-MS(_|\.|$)/i;

function variantOf(url) {
  const u = String(url || "");
  if (/COMPTT|compartment/i.test(u)) return "Compartment";
  if (/VIC/i.test(u)) return "VIC";
  if (/basic/i.test(u)) return "Basic";
  if (/standard|_STD|Math_S/i.test(u)) return "Standard";
  if (/Term2/i.test(u)) return "Term 2";
  return "";
}

export function registerExam(app, ctx = {}) {
  const { requireAuth } = ctx;
  const notExcluded = ctx.notExcluded ||
    ((v) => !/sanskrit|hindi|[\u0900-\u097F]/i.test(String(v ?? "")));
  const loadPapers = ctx.loadPapers || (() => ({ papers: [] }));

  const perUser = (name) => {
    const store = readStore(name, {});
    return store && typeof store === "object" && !Array.isArray(store) ? store : {};
  };

  /* ---------------- official papers + marking-scheme pairing -------- */
  app.get("/api/exam/papers", (req, res) => {
    const { papers } = loadPapers();
    const official = papers.filter((p) =>
      /\(official/i.test(p.source || "") &&
      notExcluded(p.subject) && notExcluded(p.title) && notExcluded(p.language) &&
      !HINDI_FILE.test(p.url || ""));
    const byUrl = new Map(official.map((p) => [p.url, p]));
    const markingFor = (p) => {
      if (!/-SQP/i.test(p.url || "")) return null;
      const msUrl = p.url.replace(/-SQP/i, "-MS");
      const ms = byUrl.get(msUrl);
      if (!ms) return null;
      return {
        title: ms.title, url: ms.url, source: ms.source,
        year: ms.year || "", type: "marking scheme",
      };
    };
    let out = official.filter((p) =>
      ["sample paper", "previous year paper"].includes(String(p.type || "").toLowerCase()) &&
      !MARKING_FILE.test(p.url || ""));
    if (req.query.class) out = out.filter((p) => Number(p.class) === Number(req.query.class));
    if (req.query.subject) {
      const want = String(req.query.subject).toLowerCase();
      out = out.filter((p) =>
        String(p.subject || "").toLowerCase().includes(want) ||
        String(p.title || "").toLowerCase().includes(want));
    }
    if (req.query.type) {
      const want = String(req.query.type).toLowerCase();
      out = out.filter((p) => String(p.type || "").toLowerCase() === want);
    }
    if (req.query.q) {
      const s = String(req.query.q).toLowerCase();
      out = out.filter((p) =>
        `${p.title} ${p.subject} ${p.year} ${p.type}`.toLowerCase().includes(s));
    }
    out = [...out].sort((a, b) =>
      (Number(b.year) || 0) - (Number(a.year) || 0) ||
      String(a.subject || "").localeCompare(String(b.subject || "")) ||
      String(a.title).localeCompare(String(b.title)));
    const total = out.length;
    const page = Math.max(1, Number(req.query.page) || 1);
    const per = Math.min(100, Math.max(1, Number(req.query.per) || 30));
    const items = out.slice((page - 1) * per, page * per).map((p) => ({
      title: p.title, class: p.class ?? null, subject: p.subject || "",
      year: p.year || "", type: p.type, source: p.source, url: p.url,
      official: true, variant: variantOf(p.url),
      markingScheme: markingFor(p),
    }));
    res.json({
      total, page, per, pages: Math.ceil(total / per), items,
      note: total === 0
        ? "No official CBSE papers are indexed for this pick. Official previous-year and sample papers in the index are Class 10 board papers."
        : undefined,
    });
  });

  /* ---------------- exam plan: countdown + syllabus checklist ------- */
  const emptyPlan = () => ({ examDates: {}, completedChapters: [], updatedAt: null });
  const planOf = (userId) => {
    const raw = perUser("exam-plans.json")[userId];
    if (!raw || typeof raw !== "object") return emptyPlan();
    return {
      examDates: raw.examDates && typeof raw.examDates === "object" ? raw.examDates : {},
      completedChapters: Array.isArray(raw.completedChapters) ? raw.completedChapters : [],
      updatedAt: raw.updatedAt || null,
    };
  };
  app.get("/api/exam-plan", requireAuth, (req, res) => {
    res.json({ plan: planOf(req.user.id) });
  });
  app.put("/api/exam-plan", requireAuth, (req, res) => {
    const body = req.body || {};
    const current = planOf(req.user.id);
    let examDates = current.examDates;
    if (body.examDates !== undefined) {
      if (!body.examDates || typeof body.examDates !== "object" || Array.isArray(body.examDates)) {
        return res.status(400).json({ error: "examDates must be an object keyed by class." });
      }
      examDates = {};
      for (const [cls, date] of Object.entries(body.examDates)) {
        const n = Number(cls);
        if (!Number.isInteger(n) || n < 1 || n > 10) {
          return res.status(400).json({ error: "Exam date classes must be between 1 and 10." });
        }
        if (date === null || date === "") continue; // cleared
        if (!isValidDateStr(date)) {
          return res.status(400).json({ error: "Exam dates must be valid YYYY-MM-DD dates." });
        }
        examDates[String(n)] = date;
      }
    }
    let completedChapters = current.completedChapters;
    if (body.completedChapters !== undefined) {
      if (!Array.isArray(body.completedChapters) || body.completedChapters.length > 2000) {
        return res.status(400).json({ error: "completedChapters must be a list of chapter keys." });
      }
      completedChapters = [...new Set(body.completedChapters.map((k) => cleanStr(k, 300)))]
        .filter((k) => k && notExcluded(k));
    }
    const plan = { examDates, completedChapters, updatedAt: new Date().toISOString() };
    const store = perUser("exam-plans.json");
    store[req.user.id] = plan;
    writeStore("exam-plans.json", store);
    res.json({ plan });
  });

  /* ---------------- progress write alias (mobile client shape) ------ */
  app.post("/api/progress", requireAuth, (req, res) => {
    const body = req.body || {};
    if (typeof body.correct !== "boolean") {
      return res.status(400).json({ error: "Pass correct: true|false." });
    }
    const subject = cleanStr(body.subject, 80) || "General";
    if (!notExcluded(subject)) {
      return res.status(400).json({ error: "That subject is not offered here." });
    }
    const clientId = cleanStr(body.id, 120) || null;
    const store = perUser("progress.json");
    const items = Array.isArray(store[req.user.id]) ? store[req.user.id] : [];
    if (clientId && items.some((a) => a.clientId === clientId)) {
      return res.json({ ok: true, duplicate: true, totalAttempts: items.length });
    }
    const at = Number(body.at) > 0 ? Number(body.at) : Date.now();
    const attempt = {
      id: randomUUID(), clientId,
      questionId: body.questionId == null ? null : cleanStr(body.questionId, 120),
      subject,
      class: body.class == null ? null : Number(body.class) || null,
      chapter: cleanStr(body.chapter, 200),
      correct: body.correct,
      source: cleanStr(body.source, 60) || "practice",
      at, date: istDate(new Date(at)), createdAt: new Date().toISOString(),
    };
    store[req.user.id] = [...items, attempt].slice(-5000);
    writeStore("progress.json", store);
    res.status(201).json({ ok: true, attempt, totalAttempts: store[req.user.id].length });
  });

  /* ---------------- revision: weakest subjects/chapters ------------- */
  app.get("/api/revision/weak", requireAuth, (req, res) => {
    const items = (() => {
      const v = perUser("progress.json")[req.user.id];
      return Array.isArray(v) ? v : [];
    })();
    const bucket = (keyOf) => {
      const map = new Map();
      for (const a of items) {
        const key = keyOf(a);
        if (!key) continue;
        const row = map.get(key) || { total: 0, correct: 0 };
        row.total += 1;
        if (a.correct) row.correct += 1;
        map.set(key, row);
      }
      return [...map.entries()]
        .map(([name, r]) => ({
          name, ...r, accuracy: r.total ? Math.round((r.correct / r.total) * 1000) / 10 : 0,
        }))
        // Weakest first; more attempts breaks ties (more evidence).
        .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
    };
    const chapters = bucket((a) => (a.chapter ? `${a.subject} · ${a.chapter}` : ""))
      .map((r) => {
        const [subject, ...rest] = r.name.split(" · ");
        return { subject, chapter: rest.join(" · "), total: r.total, correct: r.correct, accuracy: r.accuracy };
      });
    res.json({
      totalAttempts: items.length,
      subjects: bucket((a) => a.subject || "General")
        .map((r) => ({ subject: r.name, total: r.total, correct: r.correct, accuracy: r.accuracy })),
      chapters,
    });
  });
}
