/* Offline packs (Wave 10): pure helpers for downloaded study bundles.
 * A bundle is the JSON from GET /api/offline-pack — notes, flashcards,
 * questions and formulas in full, books/papers as links. The app saves
 * bundles on-device (AsyncStorage) so they open with no internet. */

export interface PackCounts {
  books: number; papers: number; papersIncluded?: number; questions: number;
  notes: number; flashcards: number; formulas: number; total: number;
}

export interface OfflineBundle {
  id: string;
  title: string;
  classLevel: number;
  subject: string;
  generatedAt?: string;
  counts: PackCounts;
  notes: unknown[];
  flashcards: unknown[];
  questions: unknown[];
  formulas: unknown[];
  books: unknown[];
  papers: unknown[];
  papersTruncated?: boolean;
}

export interface SavedPack {
  id: string;
  title: string;
  classLevel: number;
  subject: string;
  savedAt: string;
  bytes: number;
  counts: PackCounts;
  bundle: OfflineBundle;
}

export const OFFLINE_KEY = 'ss-offline-packs-v1';

const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Validate + normalise a server bundle; null when it carries no content. */
export function normaliseBundle(raw: unknown): OfflineBundle | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const classLevel = Number(r.classLevel ?? r.class);
  const subject = typeof r.subject === 'string' ? r.subject.trim() : '';
  if (!Number.isInteger(classLevel) || classLevel < 1 || classLevel > 10 || !subject) return null;
  const notes = asArray(r.notes);
  const flashcards = asArray(r.flashcards);
  const questions = asArray(r.questions);
  const formulas = asArray(r.formulas);
  const books = asArray(r.books);
  const papers = asArray(r.papers);
  if (!notes.length && !questions.length && !books.length && !papers.length) return null;
  const rawCounts = (r.counts && typeof r.counts === 'object')
    ? r.counts as Record<string, unknown> : {};
  const num = (v: unknown, fallback: number) =>
    (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : fallback);
  const counts: PackCounts = {
    books: num(rawCounts.books, books.length),
    papers: num(rawCounts.papers, papers.length),
    papersIncluded: num(rawCounts.papersIncluded, papers.length),
    questions: num(rawCounts.questions, questions.length),
    notes: num(rawCounts.notes, notes.length),
    flashcards: num(rawCounts.flashcards, flashcards.length),
    formulas: num(rawCounts.formulas, formulas.length),
    total: 0,
  };
  counts.total = num(rawCounts.total,
    counts.books + counts.papers + counts.questions + counts.notes
    + counts.flashcards + counts.formulas);
  return {
    id: typeof r.id === 'string' && r.id
      ? r.id
      : `class-${classLevel}-${subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    title: typeof r.title === 'string' && r.title
      ? r.title : `Class ${classLevel} ${subject} pack`,
    classLevel,
    subject,
    generatedAt: typeof r.generatedAt === 'string' ? r.generatedAt : undefined,
    counts,
    notes, flashcards, questions, formulas, books, papers,
    papersTruncated: r.papersTruncated === true,
  };
}

export function bundleBytes(bundle: OfflineBundle): number {
  return JSON.stringify(bundle).length;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** One honest line: what is saved in full vs what stays a link. */
export function packSummary(counts: PackCounts): string {
  return `${counts.notes} notes · ${counts.flashcards} flashcards · `
    + `${counts.questions} questions · ${counts.formulas} formulas saved in full; `
    + `${counts.books} books and ${counts.papers} papers as download links`;
}

export function makeSavedPack(bundle: OfflineBundle, savedAt: string): SavedPack {
  return {
    id: bundle.id,
    title: bundle.title,
    classLevel: bundle.classLevel,
    subject: bundle.subject,
    savedAt,
    bytes: bundleBytes(bundle),
    counts: bundle.counts,
    bundle,
  };
}

/** Insert/replace by id, newest first. */
export function upsertSavedPack(list: SavedPack[], pack: SavedPack): SavedPack[] {
  return [pack, ...list.filter((p) => p.id !== pack.id)];
}

export function removeSavedPack(list: SavedPack[], id: string): SavedPack[] {
  return list.filter((p) => p.id !== id);
}

export function totalSavedBytes(list: SavedPack[]): number {
  return list.reduce((sum, p) => sum + (Number(p.bytes) || 0), 0);
}

/** Parse the stored list defensively; drops anything malformed. */
export function parseSavedPacks(raw: string | null): SavedPack[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const out: SavedPack[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Record<string, unknown>;
      const bundle = normaliseBundle(p.bundle);
      if (!bundle) continue;
      out.push({
        id: bundle.id,
        title: bundle.title,
        classLevel: bundle.classLevel,
        subject: bundle.subject,
        savedAt: typeof p.savedAt === 'string' ? p.savedAt : '',
        bytes: Number.isFinite(Number(p.bytes)) ? Number(p.bytes) : bundleBytes(bundle),
        counts: bundle.counts,
        bundle,
      });
    }
    return out;
  } catch {
    return [];
  }
}

/* ---- Saved-pack study mode (Wave 11) ----
 * Typed, defensive views over a saved bundle so notes, flashcards and
 * questions can be studied entirely from AsyncStorage data — no network.
 * Malformed entries are dropped; question records are rebuilt field by
 * field so only the English study fields reach the UI. */

export interface PackNote {
  id: string;
  title: string;
  chapter?: number;
  book?: string;
  summary: string;
  keyPoints: string[];
  terms: { term: string; meaning: string }[];
  traps: string[];
}

export interface PackFlashcard {
  id: string;
  front: string;
  back: string;
  chapterTitle?: string;
}

export interface PackQuestion {
  id: string;
  class: number;
  subject: string;
  chapter: string;
  difficulty: string;
  type: string;
  question_en: string;
  options_en: string[];
  answer_index: number;
  explanation_en?: string;
}

export interface PackFormula {
  name: string;
  expression: string;
  note?: string;
  example?: string;
}

const rec = (v: unknown): Record<string, unknown> | null =>
  (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null);
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const strList = (v: unknown): string[] =>
  (Array.isArray(v) ? v.map(str).filter(Boolean) : []);

export function studyNotes(bundle: OfflineBundle): PackNote[] {
  const out: PackNote[] = [];
  bundle.notes.forEach((raw, i) => {
    const n = rec(raw);
    if (!n) return;
    const title = str(n.title);
    const summary = str(n.summary);
    const keyPoints = strList(n.keyPoints);
    if (!title || (!summary && !keyPoints.length)) return;
    const terms = (Array.isArray(n.terms) ? n.terms : [])
      .map((t) => rec(t))
      .filter((t): t is Record<string, unknown> => !!t && !!str(t.term))
      .map((t) => ({ term: str(t.term), meaning: str(t.meaning) }));
    out.push({
      id: str(n.id) || `note-${i}`,
      title,
      chapter: Number.isFinite(Number(n.chapter)) ? Number(n.chapter) : undefined,
      book: str(n.book) || undefined,
      summary,
      keyPoints,
      terms,
      traps: strList(n.traps),
    });
  });
  return out;
}

/** Top-level flashcards, falling back to the copies nested in notes
 *  (older saved packs may only carry the nested ones). */
export function studyFlashcards(bundle: OfflineBundle): PackFlashcard[] {
  const collect = (rawList: unknown[]): PackFlashcard[] => {
    const out: PackFlashcard[] = [];
    rawList.forEach((raw, i) => {
      const c = rec(raw);
      if (!c) return;
      const front = str(c.front);
      const back = str(c.back);
      if (!front || !back) return;
      out.push({
        id: str(c.id) || `card-${i}`,
        front,
        back,
        chapterTitle: str(c.chapterTitle) || undefined,
      });
    });
    return out;
  };
  const top = collect(bundle.flashcards);
  if (top.length) return top;
  const nested: unknown[] = [];
  for (const raw of bundle.notes) {
    const n = rec(raw);
    if (n && Array.isArray(n.flashcards)) nested.push(...n.flashcards);
  }
  return collect(nested);
}

/** Only answerable MCQs survive: real question text, 2+ options and an
 *  answer index inside the options. */
export function studyQuestions(bundle: OfflineBundle): PackQuestion[] {
  const out: PackQuestion[] = [];
  bundle.questions.forEach((raw, i) => {
    const q = rec(raw);
    if (!q) return;
    const question = str(q.question_en ?? q.question);
    const options = strList(q.options_en ?? q.options);
    const answer = Number(q.answer_index ?? q.answerIndex);
    if (!question || options.length < 2
      || !Number.isInteger(answer) || answer < 0 || answer >= options.length) return;
    out.push({
      id: str(q.id) || `question-${i}`,
      class: Number.isFinite(Number(q.class ?? q.classLevel))
        ? Number(q.class ?? q.classLevel) : bundle.classLevel,
      subject: str(q.subject) || bundle.subject,
      chapter: str(q.chapter) || bundle.subject,
      difficulty: str(q.difficulty) || 'medium',
      type: 'mcq',
      question_en: question,
      options_en: options,
      answer_index: answer,
      explanation_en: str(q.explanation_en ?? q.explanation) || undefined,
    });
  });
  return out;
}

export function studyFormulas(bundle: OfflineBundle): PackFormula[] {
  const out: PackFormula[] = [];
  for (const raw of bundle.formulas) {
    const f = rec(raw);
    if (!f) continue;
    const name = str(f.name ?? f.title);
    const expression = str(f.expression ?? f.formula);
    if (!name || !expression) continue;
    out.push({
      name,
      expression,
      note: str(f.notes ?? f.note) || undefined,
      example: str(f.example) || undefined,
    });
  }
  return out;
}

/** Actual studyable counts inside a saved bundle (after validation). */
export function packStudyCounts(bundle: OfflineBundle): {
  notes: number; flashcards: number; questions: number; formulas: number;
} {
  return {
    notes: studyNotes(bundle).length,
    flashcards: studyFlashcards(bundle).length,
    questions: studyQuestions(bundle).length,
    formulas: studyFormulas(bundle).length,
  };
}

/** Local answer check for a saved-pack question — no server round-trip. */
export function checkPackAnswer(
  question: PackQuestion, picked: number,
): { correct: boolean; correctIndex: number; explanation?: string } {
  return {
    correct: picked === question.answer_index,
    correctIndex: question.answer_index,
    explanation: question.explanation_en,
  };
}

/** Case-insensitive note search over title, summary and key points. */
export function searchPackNotes(notes: PackNote[], query: string): PackNote[] {
  const q = query.trim().toLowerCase();
  if (!q) return notes;
  return notes.filter((n) =>
    n.title.toLowerCase().includes(q)
    || n.summary.toLowerCase().includes(q)
    || n.keyPoints.some((k) => k.toLowerCase().includes(q)));
}
