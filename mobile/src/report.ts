/* Pure Progress Report builder for the Progress screen. No React, no
   storage: takes attempts (and an injectable `now`) and returns a
   structured report plus a printable/shareable plain-text version.
   Reuses analytics.ts so numbers always match the Insights section. */
import { computeInsights, type AnalyticsAttempt } from './analytics';

export interface ReportSubject {
  subject: string; total: number; correct: number; accuracy: number;
}
export interface ProgressReport {
  generatedAt: number;
  totalAttempts: number;
  totalCorrect: number;
  /** 0..1, 0 when there are no attempts. */
  accuracy: number;
  activeDays30: number;
  weekDeltaPoints: number | null;
  subjects: ReportSubject[];
  weakChapters: { subject: string; chapter: string; total: number; correct: number; accuracy: number }[];
  strongChapter: { subject: string; chapter: string; total: number; correct: number; accuracy: number } | null;
  mockSittings: number;
  latestMockAccuracy: number | null;
  nextSteps: string[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

export function buildProgressReport(
  attempts: AnalyticsAttempt[], now = Date.now(),
): ProgressReport {
  const insights = computeInsights(attempts, now);
  const totalAttempts = attempts.length;
  const totalCorrect = attempts.filter((a) => a.correct).length;

  const bySubject = new Map<string, ReportSubject>();
  for (const a of attempts) {
    const row = bySubject.get(a.subject)
      ?? { subject: a.subject, total: 0, correct: 0, accuracy: 0 };
    row.total += 1;
    if (a.correct) row.correct += 1;
    bySubject.set(a.subject, row);
  }
  const subjects = [...bySubject.values()]
    .map((r) => ({ ...r, accuracy: r.total ? r.correct / r.total : 0 }))
    .sort((a, b) => b.total - a.total);

  const weakChapters = insights.weakChapters.map((c) => ({ ...c }));
  const nextSteps: string[] = [];
  if (totalAttempts === 0) {
    nextSteps.push('Answer a few practice questions or take today\'s challenge to start your report.');
  } else {
    for (const c of weakChapters.slice(0, 3)) {
      nextSteps.push(
        `Revise ${c.subject} · ${c.chapter} (${pct(c.accuracy)} over ${c.total} attempts), then retry weak-topic practice.`,
      );
    }
    if (insights.activeDays30 < 5) {
      nextSteps.push('Study a little on more days: short daily practice beats one long session.');
    }
    if (insights.mockSessions.length === 0) {
      nextSteps.push('Try a timed mock test to check exam readiness.');
    }
    if (insights.weekDeltaPoints !== null && insights.weekDeltaPoints < 0) {
      nextSteps.push('Accuracy dipped this week: revisit chapter notes before new practice.');
    }
    if (nextSteps.length === 0) {
      nextSteps.push('Keep the streak going: daily challenge plus one mock this week.');
    }
  }

  const latestMock = insights.mockSessions.length
    ? insights.mockSessions[insights.mockSessions.length - 1]
    : null;

  return {
    generatedAt: now,
    totalAttempts,
    totalCorrect,
    accuracy: totalAttempts ? totalCorrect / totalAttempts : 0,
    activeDays30: insights.activeDays30,
    weekDeltaPoints: insights.weekDeltaPoints,
    subjects,
    weakChapters,
    strongChapter: insights.strongChapter ? { ...insights.strongChapter } : null,
    mockSittings: insights.mockSessions.length,
    latestMockAccuracy: latestMock ? latestMock.accuracy : null,
    nextSteps,
  };
}

/** Printable/shareable plain-text report (copy to clipboard / share sheet). */
export function formatProgressReport(
  report: ProgressReport,
  who: { name?: string; classLevel?: number } = {},
): string {
  const date = new Date(report.generatedAt).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
  const lines: string[] = [
    'The Success Squad — Progress Report',
    `${who.name ? `${who.name} · ` : ''}${who.classLevel ? `Class ${who.classLevel} · ` : ''}${date}`,
    '',
    `Questions attempted: ${report.totalAttempts} (${report.totalCorrect} correct)`,
    `Overall accuracy: ${report.totalAttempts ? pct(report.accuracy) : 'no attempts yet'}`,
    `Active days (last 30): ${report.activeDays30}`,
  ];
  if (report.weekDeltaPoints !== null) {
    lines.push(
      `Accuracy vs previous week: ${report.weekDeltaPoints >= 0 ? '+' : ''}${report.weekDeltaPoints} points`,
    );
  }
  if (report.mockSittings > 0) {
    lines.push(
      `Mock sittings: ${report.mockSittings}` +
      (report.latestMockAccuracy !== null
        ? ` · latest ${pct(report.latestMockAccuracy)}` : ''),
    );
  }
  if (report.subjects.length) {
    lines.push('', 'Accuracy by subject:');
    for (const s of report.subjects) {
      lines.push(`- ${s.subject}: ${s.correct}/${s.total} (${pct(s.accuracy)})`);
    }
  }
  if (report.strongChapter) {
    lines.push(
      '', `Strongest chapter: ${report.strongChapter.subject} · ${report.strongChapter.chapter} (${pct(report.strongChapter.accuracy)})`,
    );
  }
  if (report.weakChapters.length) {
    lines.push('', 'Focus next (weakest chapters):');
    for (const c of report.weakChapters) {
      lines.push(`- ${c.subject} · ${c.chapter}: ${c.correct}/${c.total} (${pct(c.accuracy)})`);
    }
  }
  lines.push('', 'Next steps:');
  report.nextSteps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  return lines.join('\n');
}
