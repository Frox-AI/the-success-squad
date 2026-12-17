/* Pure attempt analytics for the Progress screen. No React, no storage:
   every function takes the attempt list (and an injectable `now`) so the
   logic is unit-testable with plain node type-stripping. */

export interface AnalyticsAttempt {
  at: number;
  subject: string;
  chapter: string;
  correct: boolean;
  source: string;
}

export interface SourceRow {
  source: string; total: number; correct: number; accuracy: number;
}
export interface DayRow {
  /** Local YYYY-MM-DD */
  day: string; total: number; correct: number; accuracy: number;
}
export interface ChapterRow {
  subject: string; chapter: string;
  total: number; correct: number; accuracy: number;
}
export interface MockSession {
  startedAt: number; total: number; correct: number; accuracy: number;
  subjects: string[];
}
export interface Insights {
  sources: SourceRow[];
  /** Oldest -> newest, one row per day including empty days. */
  trend: DayRow[];
  /** Chapters with >=3 attempts, weakest first (max 5). */
  weakChapters: ChapterRow[];
  /** Strongest chapter with >=3 attempts, or null. */
  strongChapter: ChapterRow | null;
  /** Mock sessions oldest -> newest (attempts <20 min apart = one sitting). */
  mockSessions: MockSession[];
  /** Accuracy change last 7 days vs the 7 before, in points; null if either
      window has <5 attempts (too little data to claim a trend). */
  weekDeltaPoints: number | null;
  activeDays30: number;
  bestDay: DayRow | null;
}

const dayKey = (ms: number): string => {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const acc = (correct: number, total: number) => (total ? correct / total : 0);

export function sourceBreakdown(attempts: AnalyticsAttempt[]): SourceRow[] {
  const map = new Map<string, SourceRow>();
  for (const a of attempts) {
    const row = map.get(a.source) ?? { source: a.source, total: 0, correct: 0, accuracy: 0 };
    row.total += 1;
    if (a.correct) row.correct += 1;
    map.set(a.source, row);
  }
  return [...map.values()]
    .map((r) => ({ ...r, accuracy: acc(r.correct, r.total) }))
    .sort((a, b) => b.total - a.total);
}

export function dailyTrend(
  attempts: AnalyticsAttempt[], days = 14, now = Date.now(),
): DayRow[] {
  const byDay = new Map<string, { total: number; correct: number }>();
  for (const a of attempts) {
    const k = dayKey(a.at);
    const row = byDay.get(k) ?? { total: 0, correct: 0 };
    row.total += 1;
    if (a.correct) row.correct += 1;
    byDay.set(k, row);
  }
  const out: DayRow[] = [];
  const cursor = new Date(now);
  cursor.setHours(12, 0, 0, 0); // noon avoids DST edge skips
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(cursor);
    d.setDate(cursor.getDate() - i);
    const k = dayKey(d.getTime());
    const row = byDay.get(k) ?? { total: 0, correct: 0 };
    out.push({ day: k, ...row, accuracy: acc(row.correct, row.total) });
  }
  return out;
}

export function chapterRows(attempts: AnalyticsAttempt[]): ChapterRow[] {
  const map = new Map<string, ChapterRow>();
  for (const a of attempts) {
    const k = `${a.subject}\u0000${a.chapter}`;
    const row = map.get(k) ?? {
      subject: a.subject, chapter: a.chapter, total: 0, correct: 0, accuracy: 0,
    };
    row.total += 1;
    if (a.correct) row.correct += 1;
    map.set(k, row);
  }
  return [...map.values()].map((r) => ({ ...r, accuracy: acc(r.correct, r.total) }));
}

export function mockSessions(attempts: AnalyticsAttempt[]): MockSession[] {
  const mocks = attempts
    .filter((a) => a.source === 'mock')
    .sort((a, b) => a.at - b.at);
  const sessions: MockSession[] = [];
  let current: (MockSession & { lastAt: number; subjectSet: Set<string> }) | null = null;
  for (const a of mocks) {
    if (!current || a.at - current.lastAt > 20 * 60 * 1000) {
      if (current) sessions.push(current);
      current = {
        startedAt: a.at, lastAt: a.at, total: 0, correct: 0, accuracy: 0,
        subjects: [], subjectSet: new Set<string>(),
      };
    }
    current.total += 1;
    if (a.correct) current.correct += 1;
    current.lastAt = a.at;
    current.subjectSet.add(a.subject);
  }
  if (current) sessions.push(current);
  return sessions.map((s) => ({
    startedAt: s.startedAt, total: s.total, correct: s.correct,
    accuracy: acc(s.correct, s.total),
    subjects: [...(s as MockSession & { subjectSet: Set<string> }).subjectSet],
  }));
}

export function computeInsights(
  attempts: AnalyticsAttempt[], now = Date.now(),
): Insights {
  const chapters = chapterRows(attempts).filter((c) => c.total >= 3);
  const weakChapters = [...chapters]
    .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total)
    .slice(0, 5);
  const strongChapter = chapters.length
    ? [...chapters].sort((a, b) => b.accuracy - a.accuracy || b.total - a.total)[0]
    : null;

  const windowAcc = (fromDaysAgo: number, toDaysAgo: number) => {
    const from = now - fromDaysAgo * 86400000;
    const to = now - toDaysAgo * 86400000;
    const rows = attempts.filter((a) => a.at >= from && a.at < to);
    return { total: rows.length, accuracy: acc(rows.filter((a) => a.correct).length, rows.length) };
  };
  const last7 = windowAcc(7, 0);
  const prior7 = windowAcc(14, 7);
  const weekDeltaPoints = last7.total >= 5 && prior7.total >= 5
    ? Math.round((last7.accuracy - prior7.accuracy) * 100)
    : null;

  const trend30 = dailyTrend(attempts, 30, now);
  const active = trend30.filter((d) => d.total > 0);
  const bestDay = active.length
    ? [...active].sort((a, b) => b.total - a.total || b.accuracy - a.accuracy)[0]
    : null;

  return {
    sources: sourceBreakdown(attempts),
    trend: dailyTrend(attempts, 14, now),
    weakChapters,
    strongChapter,
    mockSessions: mockSessions(attempts),
    weekDeltaPoints,
    activeDays30: active.length,
    bestDay,
  };
}
