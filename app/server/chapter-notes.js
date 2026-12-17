// Chapter revision notes + flashcards for every curriculum chapter
// Classes 1-10 (Wave 5 added Art + Physical Education 3-10; 731 notes).
// Data: app/data/chapter-notes.json (built by scripts/build-chapter-notes.py,
// validated against curriculum.json; original study notes, not textbook text).
//
//   GET /api/chapter-notes?class=&subject=&chapter=&book=
//       -> { total, totalFlashcards, counts, items: [note...] }
//   GET /api/notes?class=&subject=&chapter=&book=   (same payload)
//       NOTE: bare GET /api/notes (no class/subject/chapter) is the existing
//       per-user notes CRUD in reader.js — this handler only answers when at
//       least one of those query params is present, otherwise it calls next().
//   GET /api/flashcards?class=&subject=&chapter=&book=&limit=
//       -> { total, items: [{id,class,subject,book,chapter,chapterTitle,front,back}] }
//
// `chapter` matches a chapter number ("3") or title (exact or substring,
// case-insensitive). `book` disambiguates repeated chapter numbers/titles
// across books (e.g. Class 10 English / Social Science). Public read-only:
// revision content needs no auth.
import { readFileSync } from "node:fs";
import path from "node:path";

export function registerChapterNotes(app, { dataDir, notExcluded = () => true } = {}) {
  let data = { meta: {}, notes: [] };
  try {
    data = JSON.parse(readFileSync(path.join(dataDir, "chapter-notes.json"), "utf8"));
  } catch (err) {
    console.warn("chapter-notes.json not loaded:", err?.message || err);
  }
  const notes = (data.notes || []).filter(
    (n) => notExcluded(n.subject) && notExcluded(n.title) && notExcluded(n.book));
  const allCards = notes.flatMap((n) => n.flashcards || []);

  const norm = (v) => String(v ?? "").trim().toLowerCase();
  function filterNotes(query) {
    const cls = query.class != null && query.class !== "" ? Number(query.class) : null;
    const subject = norm(query.subject);
    const book = norm(query.book);
    const chapter = norm(query.chapter);
    return notes.filter((n) => {
      if (cls != null && n.class !== cls) return false;
      if (subject && norm(n.subject) !== subject) return false;
      if (book && norm(n.book) !== book && !norm(n.book).includes(book)) return false;
      if (chapter) {
        const byNumber = /^\d+$/.test(chapter) && n.chapter === Number(chapter);
        const byTitle = norm(n.title) === chapter || norm(n.title).includes(chapter);
        if (!byNumber && !byTitle) return false;
      }
      return true;
    });
  }

  const notesPayload = (query) => {
    const items = filterNotes(query);
    return {
      total: items.length,
      totalFlashcards: items.reduce((s, n) => s + (n.flashcards?.length || 0), 0),
      counts: data.meta?.countsByClassSubject || {},
      scope: data.meta?.scope || null,
      items,
    };
  };

  app.get("/api/chapter-notes", (req, res) => res.json(notesPayload(req.query)));

  // Chapter-notes view of /api/notes — only when scoped by class/subject/
  // chapter/book; unscoped requests fall through to user-notes CRUD.
  app.get("/api/notes", (req, res, next) => {
    const { class: cls, subject, chapter, book } = req.query;
    if (cls == null && !subject && !chapter && !book) return next();
    return res.json(notesPayload(req.query));
  });

  app.get("/api/flashcards", (req, res) => {
    const scoped = filterNotes(req.query);
    let items = scoped.flatMap((n) => n.flashcards || []);
    const limit = Math.min(500, Math.max(0, Number(req.query.limit) || 0));
    const total = items.length;
    if (limit > 0) items = items.slice(0, limit);
    res.json({ total, returned: items.length, items });
  });

  console.log(`Chapter notes loaded: ${notes.length} notes, ${allCards.length} flashcards`);
  return { notes, flashcards: allCards };
}
