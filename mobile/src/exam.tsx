import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CalendarClock, Check, ChevronRight, Crosshair,
  FileText, Flag, Layers, ListChecks, Timer, TrendingDown, X,
} from 'lucide-react-native';
import {
  API_BASE, api, isExcluded, type Chapter, type Question,
} from './api';
import { useStore } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI,
  Glass, Press, PrimaryButton, QuestionCard, Rise, Screen, SectionTitle, Skeleton,
  subjectIcon, useFetch, useLayout, useSubjects,
} from './components';
import { AnimatedBar, FlipCard, ProgressRing, colWidth } from './motion';
import { recordAttempt, useAttempts, type Attempt } from './features';
import type { Nav } from './nav';

/* =====================================================================
   EXAM MODE — previous-year/sample paper attempts, revision from weak
   topics, exam countdown + syllabus completion tracker.

   Honesty rules baked in:
   - Paper mode lists OFFICIAL CBSE papers only (/api/exam/papers).
   - A paper's own questions are not parsed into tappable questions yet,
     so the timed attempt uses matched practice questions from the bank
     for the same class+subject and says so on screen, before starting.
   - Solutions = the official marking scheme paired by the server when
     one is indexed; otherwise the paper itself in the native reader,
     labelled as having no paired scheme.
   - Revision weakness comes from real attempts (this device + synced
     account attempts). With no attempts it is a labelled starter set,
     never invented "weak topics".
   - Countdown/checklist persist on device first, sync to the account
     (/api/exam-plan) best-effort.
   ===================================================================== */

/* ---------------- shared API helpers ---------------- */
async function authToken(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem('success-squad-v1');
    return raw ? (JSON.parse(raw).token ?? null) : null;
  } catch { return null; }
}
async function eapi<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await authToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new Error('Cannot reach the Success Squad server. Check your connection and try again.');
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  if (!res.ok) {
    throw new Error((data as { error?: string } | null)?.error
      ?? `Server error (${res.status}). Please try again.`);
  }
  return data as T;
}
const enc = encodeURIComponent;

/* ---------------- exam plan store (local-first + sync) ---------------- */
export interface ExamPlan {
  examDates: Record<string, string>;
  completedChapters: string[];
  updatedAt: string | null;
}
const PLAN_KEY = 'ss-exam-plan-v1';
const EMPTY_PLAN: ExamPlan = { examDates: {}, completedChapters: [], updatedAt: null };
const planListeners = new Set<() => void>();
const emitPlan = () => planListeners.forEach((fn) => fn());

async function loadPlanLocal(): Promise<ExamPlan> {
  try {
    const raw = await AsyncStorage.getItem(PLAN_KEY);
    if (!raw) return EMPTY_PLAN;
    const p = JSON.parse(raw) as Partial<ExamPlan>;
    return {
      examDates: p.examDates ?? {},
      completedChapters: Array.isArray(p.completedChapters) ? p.completedChapters : [],
      updatedAt: p.updatedAt ?? null,
    };
  } catch { return EMPTY_PLAN; }
}
async function savePlan(plan: ExamPlan): Promise<void> {
  const stamped = { ...plan, updatedAt: new Date().toISOString() };
  try { await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(stamped)); } catch { /* full */ }
  emitPlan();
  if (await authToken()) {
    eapi('/api/exam-plan', { method: 'PUT', body: JSON.stringify(stamped) }).catch(() => {});
  }
}
/** Local plan, merged with the account copy when signed in (union of
 *  completed chapters; newer exam dates win). Never blocks local use. */
export function useExamPlan(): { plan: ExamPlan; ready: boolean; save: (p: ExamPlan) => Promise<void> } {
  const [plan, setPlan] = useState<ExamPlan>(EMPTY_PLAN);
  const [ready, setReady] = useState(false);
  const reload = useCallback(() => {
    loadPlanLocal().then((p) => { setPlan(p); setReady(true); });
  }, []);
  useEffect(() => {
    reload();
    planListeners.add(reload);
    (async () => {
      if (!(await authToken())) return;
      try {
        const { plan: remote } = await eapi<{ plan: ExamPlan }>('/api/exam-plan');
        const local = await loadPlanLocal();
        const remoteNewer = (remote.updatedAt ?? '') > (local.updatedAt ?? '');
        const merged: ExamPlan = {
          examDates: remoteNewer
            ? { ...local.examDates, ...remote.examDates }
            : { ...remote.examDates, ...local.examDates },
          completedChapters: [...new Set([...local.completedChapters, ...remote.completedChapters])],
          updatedAt: remoteNewer ? remote.updatedAt : local.updatedAt,
        };
        if (JSON.stringify(merged) !== JSON.stringify(local)) {
          await AsyncStorage.setItem(PLAN_KEY, JSON.stringify(merged)).catch(() => {});
          emitPlan();
        }
      } catch { /* offline: local plan stands */ }
    })();
    return () => { planListeners.delete(reload); };
  }, [reload]);
  return { plan, ready, save: savePlan };
}

export const chapterKey = (cls: number, subject: string, title: string) =>
  `${cls}|${subject}|${title}`;
export function daysUntil(dateStr: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return null;
  const target = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}
const prettyDate = (dateStr: string) => {
  const d = new Date(`${dateStr}T00:00:00`);
  return Number.isNaN(d.getTime()) ? dateStr
    : d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};

/* =====================================================================
   1. PREVIOUS-YEAR / SAMPLE PAPER MODE
   ===================================================================== */
export interface ExamPaper {
  title: string; class: number | null; subject: string; year: number | string;
  type: string; source: string; url: string; official: boolean; variant: string;
  markingScheme: { title: string; url: string; source: string; year: number | string } | null;
}
interface PaperAttemptState {
  paper: ExamPaper;
  questions: Question[];
  answers: Record<string, number>;
  marked: string[];
  index: number;
  deadline: number;
  durationMin: number;
  finished: boolean;
  recorded: boolean;
}
const ATTEMPT_KEY = 'ss-paper-attempt-v1';
const DURATIONS = [30, 60, 90, 180];

async function matchedQuestions(paper: ExamPaper): Promise<Question[]> {
  const cls = Number(paper.class) || 10;
  const subject = paper.subject || undefined;
  const r = await api.questions({ class: cls, subject, per: 30 });
  let items = r.items.filter((q) => q.options_en?.length >= 2);
  if (items.length < 5 && subject) {
    // Subject label has no bank match (e.g. a language paper): fall back
    // to mixed class questions, still labelled honestly on screen.
    const mixed = await api.questions({ class: cls, per: 30 });
    items = mixed.items.filter((q) => q.options_en?.length >= 2);
  }
  return items.slice(0, 20);
}

export function PaperModeScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const [cls, setCls] = useState(profile.classLevel);
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [type, setType] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [per, setPer] = useState(30);
  const [attempt, setAttempt] = useState<PaperAttemptState | null>(null);
  const [starting, setStarting] = useState<string | null>(null);
  const [startError, setStartError] = useState('');
  const [duration, setDuration] = useState(60);
  const subjects = useSubjects(cls);

  // Restore an in-progress attempt (survives opening the reader etc.).
  useEffect(() => {
    AsyncStorage.getItem(ATTEMPT_KEY).then((raw) => {
      if (!raw) return;
      try {
        const saved = JSON.parse(raw) as PaperAttemptState;
        if (saved?.paper?.url && saved.questions?.length) setAttempt(saved);
      } catch { /* ignore */ }
    }).catch(() => {});
  }, []);
  const persistAttempt = useCallback((next: PaperAttemptState | null) => {
    setAttempt(next);
    if (next) AsyncStorage.setItem(ATTEMPT_KEY, JSON.stringify(next)).catch(() => {});
    else AsyncStorage.removeItem(ATTEMPT_KEY).catch(() => {});
  }, []);

  const papers = useFetch(async () => {
    const qs = new URLSearchParams({ class: String(cls), per: String(per) });
    if (subject) qs.set('subject', subject);
    if (type) qs.set('type', type);
    const r = await eapi<{ total: number; items: ExamPaper[]; note?: string }>(
      `/api/exam/papers?${qs.toString()}`);
    return { ...r, items: r.items.filter((p) => !isExcluded(p.subject) && !isExcluded(p.title)) };
  }, [cls, subject, type, per]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = papers.data?.items ?? [];
    return q ? items.filter((p) =>
      `${p.title} ${p.subject} ${p.year} ${p.variant}`.toLowerCase().includes(q)) : items;
  }, [papers.data, query]);

  const startAttempt = async (paper: ExamPaper) => {
    setStarting(paper.url); setStartError('');
    try {
      const questions = await matchedQuestions(paper);
      if (questions.length === 0) {
        setStartError(`No matched practice questions for Class ${paper.class ?? cls} ${paper.subject || ''} in the bank yet, so a timed attempt cannot be set honestly. You can still read the paper itself.`);
        return;
      }
      persistAttempt({
        paper, questions, answers: {}, marked: [], index: 0,
        deadline: Date.now() + duration * 60_000, durationMin: duration,
        finished: false, recorded: false,
      });
    } catch (e) {
      setStartError(e instanceof Error ? e.message : 'Could not start the attempt. Try again.');
    } finally { setStarting(null); }
  };

  if (attempt) {
    return (
      <PaperAttempt nav={nav} attempt={attempt}
        onChange={persistAttempt} onExit={() => persistAttempt(null)} />
    );
  }

  return (
    <Screen title="Previous-year papers"
      subtitle="Official CBSE previous-year and sample papers, with a timed attempt mode."
      onBack={nav.pop} onRefresh={papers.refresh} refreshing={papers.refreshing}>
      <Text style={[styles.filterLabel, { color: t.muted }]}>Class</Text>
      <View style={styles.wrapRow}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
          <Chip key={c} label={`${c}`} active={cls === c}
            onPress={() => { setCls(c); setSubject(undefined); setPer(30); }} />
        ))}
      </View>
      <Text style={[styles.filterLabel, { color: t.muted }]}>Subject</Text>
      <View style={styles.wrapRow}>
        <Chip label="All subjects" active={!subject} onPress={() => { setSubject(undefined); setPer(30); }} />
        {subjects.map((s) => (
          <Chip key={s} label={s} active={subject === s}
            onPress={() => { setSubject(s); setPer(30); }} />
        ))}
      </View>
      <Text style={[styles.filterLabel, { color: t.muted }]}>Paper type</Text>
      <View style={[styles.wrapRow, { marginBottom: 14 }]}>
        <Chip label="All official" active={!type} onPress={() => { setType(undefined); setPer(30); }} />
        <Chip label="Previous year" active={type === 'previous year paper'}
          onPress={() => { setType('previous year paper'); setPer(30); }} />
        <Chip label="Sample paper" active={type === 'sample paper'}
          onPress={() => { setType('sample paper'); setPer(30); }} />
      </View>
      <Field label="Search these papers" value={query} onChangeText={setQuery}
        placeholder="e.g. mathematics standard 2025" returnKeyType="search" />
      <Glass style={{ padding: 16, gap: 10, marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Timer size={22} color={t.coral} />
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink, flex: 1 }}>
            Timed attempt length
          </Text>
        </View>
        <View style={styles.wrapRow}>
          {DURATIONS.map((d) => (
            <Chip key={d} label={`${d} min`} active={duration === d} onPress={() => setDuration(d)} />
          ))}
        </View>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
          The paper itself opens in the reader. Its own questions are not parsed into
          tappable questions yet, so a timed attempt uses matched practice questions
          from the bank for the same class and subject — labelled as such, never
          passed off as the paper's questions. Finish to open the official marking
          scheme where one is indexed.
        </Text>
      </Glass>
      {startError ? (
        <Glass style={{ padding: 16, marginBottom: 14, borderColor: t.coral }}>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 20 }}>{startError}</Text>
        </Glass>
      ) : null}
      {papers.loading && <><Skeleton /><Skeleton /><Skeleton /></>}
      {papers.error && <ErrorState message={papers.error} onRetry={papers.retry} />}
      {!papers.loading && !papers.error && visible.length === 0 && (
        <EmptyState title={`No official Class ${cls} papers for this pick`}
          body={papers.data?.note
            ?? 'Try clearing the subject or type filter. Official papers in the index are Class 10 board papers.'}
          actionLabel={cls !== 10 ? 'Show Class 10 official papers' : 'Clear filters'}
          onAction={() => {
            if (cls !== 10) setCls(10);
            setSubject(undefined); setType(undefined); setQuery(''); setPer(30);
          }} />
      )}
      {!papers.loading && papers.data && visible.length > 0 && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 12 }}>
          {papers.data.total.toLocaleString('en-IN')} official papers · showing {visible.length}
          {query.trim() ? ` matching “${query.trim()}”` : ''}
        </Text>
      )}
      {visible.map((p, i) => (
        <Rise key={`${p.url}-${i}`} index={i % 8}>
          <Glass style={styles.paperCard}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
              <FileText size={24} color={t.ice} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink, lineHeight: 21 }}>
                  {p.title}{p.variant ? ` · ${p.variant}` : ''}
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted, marginTop: 3 }}>
                  {[p.subject, p.year, p.type, p.source,
                    p.markingScheme ? 'marking scheme paired' : 'no paired marking scheme']
                    .filter(Boolean).join(' · ')}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: layout.mobile ? 'column' : 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton label="Read paper"
                  onPress={() => nav.push({
                    name: 'reader', title: p.title, url: p.url, kind: 'paper', source: p.source,
                    fallback: 'This official paper could not be opened inside the app right now. Try again shortly.',
                  })} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton coral loading={starting === p.url}
                  label={`Timed attempt · ${duration} min`}
                  onPress={() => { void startAttempt(p); }} />
              </View>
            </View>
          </Glass>
        </Rise>
      ))}
      {papers.data && papers.data.total > (papers.data.items.length) && !query.trim() && (
        <PrimaryButton label={`Load more (${papers.data.items.length} of ${papers.data.total})`}
          onPress={() => setPer((n) => Math.min(100, n + 30))} />
      )}
    </Screen>
  );
}

function PaperAttempt({ nav, attempt, onChange, onExit }: {
  nav: Nav; attempt: PaperAttemptState;
  onChange: (a: PaperAttemptState | null) => void; onExit: () => void;
}) {
  const { t } = useStore();
  const [now, setNow] = useState(Date.now());
  const [confirmFinish, setConfirmFinish] = useState(false);
  const { paper, questions, answers, marked, index, finished } = attempt;
  const q = questions[index];
  const answeredCount = Object.keys(answers).length;
  const secondsLeft = Math.max(0, Math.floor((attempt.deadline - now) / 1000));
  const score = questions.filter((x) => answers[x.id] === x.answer_index).length;

  const finish = useCallback(() => {
    if (attempt.finished) return;
    const done = { ...attempt, finished: true };
    onChange(done);
    if (!attempt.recorded) {
      questions.forEach((x) => {
        if (answers[x.id] === undefined) return;
        void recordAttempt({
          subject: x.subject, chapter: x.chapter,
          correct: answers[x.id] === x.answer_index, source: 'paper',
        });
      });
      onChange({ ...done, recorded: true });
    }
  }, [attempt, answers, onChange, questions]);

  useEffect(() => {
    if (finished) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [finished]);
  useEffect(() => {
    if (!finished && secondsLeft <= 0) finish();
  }, [finished, secondsLeft, finish]);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const solutions = paper.markingScheme;

  if (finished) {
    return (
      <Screen title="Attempt finished" subtitle={paper.title} onBack={onExit}>
        <Glass strong style={{ padding: 24, alignItems: 'center', gap: 12, marginBottom: 16 }}>
          <ProgressRing progress={questions.length ? score / questions.length : 0} size={124}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 24, color: t.ink }}>
              {score}/{questions.length}
            </Text>
          </ProgressRing>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, textAlign: 'center', lineHeight: 21 }}>
            {answeredCount} of {questions.length} matched practice questions answered.
            This score is for the matched practice set, not the paper itself — now
            check the official {solutions ? 'marking scheme' : 'paper'} in the reader
            and mark your written attempt against it.
          </Text>
          <View style={{ alignSelf: 'stretch', gap: 10 }}>
            {solutions ? (
              <PrimaryButton label="Open official marking scheme (solutions)"
                onPress={() => nav.push({
                  name: 'reader', title: solutions.title, url: solutions.url,
                  kind: 'paper', source: solutions.source,
                  fallback: 'The marking scheme could not be opened inside the app right now. Try again shortly.',
                })} />
            ) : (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.coral, textAlign: 'center', lineHeight: 19 }}>
                No official marking scheme is paired with this paper in the index yet.
              </Text>
            )}
            <PrimaryButton label="Open the paper in the reader"
              onPress={() => nav.push({
                name: 'reader', title: paper.title, url: paper.url, kind: 'paper',
                source: paper.source,
                fallback: 'This official paper could not be opened inside the app right now. Try again shortly.',
              })} />
            <PrimaryButton label="Revise my weak topics"
              onPress={() => nav.push({ name: 'revision' })} />
            <PrimaryButton label="Back to papers" onPress={onExit} />
          </View>
        </Glass>
        <SectionTitle>Review the matched questions</SectionTitle>
        {questions.map((x, i) => {
          const picked = answers[x.id];
          const ok = picked === x.answer_index;
          return (
            <Glass key={x.id} style={{ padding: 16, marginBottom: 12, gap: 8 }}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                {picked === undefined
                  ? <Flag size={20} color={t.faint} />
                  : ok ? <Check size={20} color={t.mint} /> : <X size={20} color={t.coral} />}
                <Text style={{ flex: 1, fontFamily: FONT_SEMI, fontSize: 15, color: t.ink, lineHeight: 22 }}>
                  {i + 1}. {x.question_en}
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
                {picked === undefined ? 'Not answered. ' : ok ? 'Correct. ' : `You picked “${x.options_en[picked]}”. `}
                Answer: {x.options_en[x.answer_index]}
                {x.explanation_en ? `\n${x.explanation_en}` : ''}
              </Text>
            </Glass>
          );
        })}
      </Screen>
    );
  }

  return (
    <Screen title="Timed attempt" subtitle={paper.title} onBack={onExit}>
      <Glass style={{ padding: 14, marginBottom: 14 }}>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
          Matched practice set for Class {paper.class ?? ''} {paper.subject || 'mixed subjects'} —
          these are bank questions matched to this paper, not the paper's own questions
          (those are in the reader). Answers are not revealed until you finish.
        </Text>
      </Glass>
      <View style={styles.mockMeta}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted }}>
          Question {index + 1} of {questions.length} · {answeredCount} answered
          {marked.length ? ` · ${marked.length} marked` : ''}
        </Text>
        <Text style={{
          fontFamily: FONT_DISPLAY, fontSize: 20,
          color: secondsLeft < 300 ? t.coral : t.ink,
        }}>
          {mm}:{ss}
        </Text>
      </View>
      <AnimatedBar progress={answeredCount / Math.max(questions.length, 1)} color={t.coral} />
      <View style={{ height: 14 }} />
      {/* Question palette */}
      <View style={[styles.wrapRow, { marginBottom: 16 }]}>
        {questions.map((x, i) => {
          const state = i === index ? 'current'
            : marked.includes(x.id) ? 'marked'
            : answers[x.id] !== undefined ? 'answered' : 'todo';
          const bg = state === 'current' ? t.ice
            : state === 'marked' ? t.coral
            : state === 'answered' ? t.mint : t.chip;
          const fg = state === 'todo' ? t.muted : t.onAccent;
          return (
            <Press key={x.id} label={`Go to question ${i + 1}${state === 'answered' ? ', answered' : state === 'marked' ? ', marked for review' : ''}`}
              onPress={() => { setConfirmFinish(false); onChange({ ...attempt, index: i }); }}>
              <View style={[styles.paletteBtn, { backgroundColor: bg, borderColor: t.border }]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: fg }}>{i + 1}</Text>
              </View>
            </Press>
          );
        })}
      </View>
      {q && (
        <Glass strong style={{ padding: 20, gap: 12 }}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted }}>
            {q.subject} · {q.chapter} · {q.difficulty}
          </Text>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 17, color: t.ink, lineHeight: 25 }}>
            {q.question_en}
          </Text>
          <View style={{ gap: 10 }}>
            {q.options_en.map((opt, i) => {
              const picked = answers[q.id] === i;
              return (
                <Press key={i} label={opt}
                  onPress={() => onChange({
                    ...attempt, answers: { ...answers, [q.id]: i },
                  })}>
                  <View style={[styles.option, {
                    backgroundColor: picked ? t.mint : t.chip, borderColor: t.border,
                  }]}>
                    <Text style={{
                      fontFamily: FONT_MED, fontSize: 15, flex: 1,
                      color: picked ? t.onAccent : t.ink,
                    }}>
                      {opt}
                    </Text>
                    {picked && <Check size={20} color={t.onAccent} />}
                  </View>
                </Press>
              );
            })}
          </View>
        </Glass>
      )}
      <View style={{ height: 14 }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <PrimaryButton label="Previous" disabled={index === 0}
            onPress={() => onChange({ ...attempt, index: Math.max(0, index - 1) })} />
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton coral={!!q && marked.includes(q.id)}
            label={q && marked.includes(q.id) ? 'Unmark' : 'Mark for review'}
            onPress={() => {
              if (!q) return;
              onChange({
                ...attempt,
                marked: marked.includes(q.id)
                  ? marked.filter((id) => id !== q.id) : [...marked, q.id],
              });
            }} />
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton label="Next" disabled={index + 1 >= questions.length}
            onPress={() => onChange({ ...attempt, index: Math.min(questions.length - 1, index + 1) })} />
        </View>
      </View>
      <View style={{ height: 12 }} />
      {confirmFinish ? (
        <Glass style={{ padding: 16, gap: 10, borderColor: t.coral }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
            Finish now? {questions.length - answeredCount} unanswered
            {marked.length ? `, ${marked.length} marked for review` : ''}.
          </Text>
          <PrimaryButton coral label="Finish and see solutions" onPress={finish} />
          <PrimaryButton label="Keep going" onPress={() => setConfirmFinish(false)} />
        </Glass>
      ) : (
        <PrimaryButton coral label="Finish attempt"
          onPress={() => (answeredCount < questions.length ? setConfirmFinish(true) : finish())} />
      )}
      <View style={{ height: 10 }} />
      <Press onPress={onExit} label="Discard this attempt">
        <Text style={{
          fontFamily: FONT_SEMI, fontSize: 14, color: t.coral,
          textAlign: 'center', paddingVertical: 10,
        }}>
          Discard attempt
        </Text>
      </Press>
    </Screen>
  );
}

/* =====================================================================
   2. REVISION MODE — weak topics from real attempts
   ===================================================================== */
export interface WeakRow { subject: string; chapter?: string; total: number; correct: number; accuracy: number }
export function weakTopics(attempts: Attempt[]): { subjects: WeakRow[]; chapters: WeakRow[] } {
  const bucket = (keyOf: (a: Attempt) => string | null) => {
    const map = new Map<string, { total: number; correct: number }>();
    attempts.forEach((a) => {
      const key = keyOf(a);
      if (!key || isExcluded(key)) return;
      const row = map.get(key) ?? { total: 0, correct: 0 };
      row.total += 1;
      if (a.correct) row.correct += 1;
      map.set(key, row);
    });
    return [...map.entries()]
      .map(([name, r]) => ({ name, ...r, accuracy: r.total ? r.correct / r.total : 0 }))
      .sort((a, b) => a.accuracy - b.accuracy || b.total - a.total);
  };
  return {
    subjects: bucket((a) => a.subject || null)
      .map((r) => ({ subject: r.name, total: r.total, correct: r.correct, accuracy: r.accuracy })),
    chapters: bucket((a) => (a.chapter ? `${a.subject} · ${a.chapter}` : null))
      .map((r) => {
        const [subject, ...rest] = r.name.split(' · ');
        return { subject, chapter: rest.join(' · '), total: r.total, correct: r.correct, accuracy: r.accuracy };
      }),
  };
}

/** Local attempts merged with synced account attempts (dedupe by id).
 *  Works fully offline/local; the server copy only adds history. */
function useAllAttempts(): { attempts: Attempt[]; ready: boolean; synced: boolean } {
  const local = useAttempts();
  const [remote, setRemote] = useState<Attempt[]>([]);
  const [synced, setSynced] = useState(false);
  useEffect(() => {
    (async () => {
      if (!(await authToken())) return;
      try {
        const r = await eapi<{ attempts?: Attempt[] }>('/api/progress');
        setRemote(Array.isArray(r.attempts) ? r.attempts : []);
        setSynced(true);
      } catch { /* local fallback stands */ }
    })();
  }, []);
  const attempts = useMemo(() => {
    const seen = new Set(local.items.map((a) => a.id));
    return [...local.items, ...remote.filter((a) => a.id && !seen.has(a.id))]
      .filter((a) => !isExcluded(a.subject));
  }, [local.items, remote]);
  return { attempts, ready: local.ready, synced };
}

async function revisionQuestions(
  cls: number, weak: { subjects: WeakRow[]; chapters: WeakRow[] },
): Promise<Question[]> {
  // Target the weakest chapters first, then weakest subjects; top up
  // with mixed class questions so the set is always a full sitting.
  const picked: Question[] = [];
  const seen = new Set<string>();
  const add = (items: Question[], cap: number) => {
    for (const q of items) {
      if (picked.length >= cap) return;
      if (seen.has(q.id) || (q.options_en?.length ?? 0) < 2) continue;
      seen.add(q.id); picked.push(q);
    }
  };
  for (const row of weak.chapters.slice(0, 3)) {
    const r = await api.questions({ class: cls, subject: row.subject, per: 30 }).catch(() => null);
    if (r) add(r.items.filter((q) => q.chapter === row.chapter), 12);
  }
  for (const row of weak.subjects.slice(0, 2)) {
    const r = await api.questions({ class: cls, subject: row.subject, per: 30 }).catch(() => null);
    if (r) add(r.items, 12);
  }
  if (picked.length < 10) {
    const mixed = await api.questions({ class: cls, per: 30 }).catch(() => null);
    if (mixed) add(mixed.items, 12);
  }
  return picked.slice(0, 12);
}

export function RevisionScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const { attempts, ready, synced } = useAllAttempts();
  const weak = useMemo(() => weakTopics(attempts), [attempts]);
  const hasHistory = attempts.length > 0;
  const [mode, setMode] = useState<'practice' | 'flashcards'>('practice');
  const [nonce, setNonce] = useState(0);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);

  const set = useFetch(
    () => (ready ? revisionQuestions(profile.classLevel, weak) : Promise.resolve([] as Question[])),
    // Rebuild when history first loads or the student asks for a new set.
    [ready, hasHistory, profile.classLevel, nonce]);
  const items = set.data ?? [];
  const q = items[index];
  const done = items.length > 0 && index >= items.length;

  const restart = () => {
    setIndex(0); setScore(0); setAnswered(0); setFlipped(false); setKnown(0);
    setNonce((n) => n + 1);
  };

  return (
    <Screen title="Revision"
      subtitle={hasHistory
        ? `Targeted at your weakest topics · Class ${profile.classLevel}`
        : `Class ${profile.classLevel} starter revision`}
      onBack={nav.pop} onRefresh={set.refresh} refreshing={set.refreshing}>
      {!ready && <Skeleton height={160} />}
      {ready && !hasHistory && (
        <Glass style={{ padding: 18, gap: 8, marginBottom: 16 }}>
          <Crosshair size={26} color={t.ice} />
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>
            No attempts on this device yet
          </Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
            Revision targets your weakest subjects and chapters once you have answered
            some questions. Until then this is a starter set for your class — every
            answer you give here starts building your real weak-topic list.
          </Text>
          <PrimaryButton label="Do today's daily challenge first"
            onPress={() => nav.push({ name: 'daily' })} />
        </Glass>
      )}
      {ready && hasHistory && (
        <>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginBottom: 12 }}>
            Based on {attempts.length} attempt{attempts.length === 1 ? '' : 's'}
            {synced ? ' (this device + your account)' : ' on this device'}.
            Weakest first:
          </Text>
          <View style={styles.tileGrid}>
            {weak.subjects.slice(0, 3).map((row, i) => (
              <Rise key={row.subject} index={i}
                style={{ width: layout.mobile ? '100%' : colWidth(3) }}>
                <Glass style={{ padding: 16, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <TrendingDown size={18} color={row.accuracy < 0.5 ? t.coral : t.ice} />
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink, flex: 1 }}>
                      {row.subject}
                    </Text>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted }}>
                      {Math.round(row.accuracy * 100)}%
                    </Text>
                  </View>
                  <AnimatedBar progress={row.accuracy}
                    color={row.accuracy >= 0.7 ? t.mint : row.accuracy >= 0.4 ? t.ice : t.coral} />
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                    {row.correct}/{row.total} correct
                  </Text>
                </Glass>
              </Rise>
            ))}
          </View>
          {weak.chapters.length > 0 && (
            <>
              <SectionTitle>Weakest chapters</SectionTitle>
              {weak.chapters.slice(0, 5).map((row) => (
                <Glass key={`${row.subject}-${row.chapter}`}
                  style={[styles.rowCard, { marginBottom: 10 }]}>
                  {React.createElement(subjectIcon(row.subject), { size: 20, color: t.coral })}
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>{row.chapter}</Text>
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                      {row.subject} · {row.correct}/{row.total} correct
                    </Text>
                  </View>
                  <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.coral }}>
                    {Math.round(row.accuracy * 100)}%
                  </Text>
                </Glass>
              ))}
            </>
          )}
        </>
      )}

      <SectionTitle>{hasHistory ? 'Targeted practice set' : 'Starter set'}</SectionTitle>
      <View style={[styles.wrapRow, { marginBottom: 14 }]}>
        <Chip label="Practice questions" active={mode === 'practice'}
          onPress={() => { setMode('practice'); setIndex(0); setFlipped(false); }} />
        <Chip label="Flashcards" active={mode === 'flashcards'}
          onPress={() => { setMode('flashcards'); setIndex(0); setFlipped(false); }} />
        <Chip label="New set" active={false} onPress={restart} />
      </View>
      {set.loading && <Skeleton height={260} />}
      {set.error && <ErrorState message={set.error} onRetry={set.retry} />}
      {!set.loading && !set.error && items.length === 0 && ready && (
        <EmptyState title="No revision questions available"
          body={`The Class ${profile.classLevel} question bank returned nothing for this set. Try again, or practise a subject directly.`}
          actionLabel="Try again" onAction={set.retry} />
      )}
      {items.length > 0 && !done && q && mode === 'practice' && (
        <>
          <View style={styles.mockMeta}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
              Question {index + 1} of {items.length}
              {answered ? ` · ${score}/${answered} correct so far` : ''}
            </Text>
            <Crosshair size={18} color={t.coral} />
          </View>
          <AnimatedBar progress={answered / items.length} color={t.coral} />
          <View style={{ height: 14 }} />
          <QuestionCard key={`${q.id}-${index}`} q={q}
            onAnswered={(ok) => {
              setAnswered((a) => a + 1);
              if (ok) setScore((s) => s + 1);
              void recordAttempt({
                subject: q.subject, chapter: q.chapter, correct: ok, source: 'revision',
              });
            }} />
          <View style={{ height: 14 }} />
          <PrimaryButton label={index + 1 === items.length ? 'Finish revision set' : 'Next question'}
            onPress={() => setIndex((i) => i + 1)} />
        </>
      )}
      {items.length > 0 && !done && q && mode === 'flashcards' && (
        <View style={{ maxWidth: layout.desktop ? 680 : undefined, alignSelf: 'center', width: '100%' }}>
          <View style={styles.mockMeta}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
              Card {index + 1} of {items.length} · known {known}
            </Text>
            <Layers size={18} color={t.ice} />
          </View>
          <AnimatedBar progress={index / items.length} />
          <View style={{ height: 14 }} />
          <Press onPress={() => setFlipped((f) => !f)}
            label={flipped ? 'Show question' : 'Reveal answer'}>
            <FlipCard flipped={flipped} height={layout.desktop ? 320 : 280}
              front={(
                <Glass strong style={styles.flashFace}>
                  <Layers size={26} color={t.ice} />
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted }}>
                    {q.subject} · {q.chapter}
                  </Text>
                  <Text style={{
                    fontFamily: FONT_SEMI, fontSize: 19, color: t.ink,
                    lineHeight: 28, textAlign: 'center',
                  }}>
                    {q.question_en}
                  </Text>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint }}>Tap to flip</Text>
                </Glass>
              )}
              back={(
                <Glass strong style={[styles.flashFace, { borderColor: t.mint }]}>
                  <Check size={26} color={t.mint} />
                  <Text style={{
                    fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink,
                    lineHeight: 28, textAlign: 'center',
                  }}>
                    {q.options_en[q.answer_index]}
                  </Text>
                  {q.explanation_en ? (
                    <Text style={{
                      fontFamily: FONT_BODY, fontSize: 14, color: t.muted,
                      lineHeight: 21, textAlign: 'center',
                    }}>
                      {q.explanation_en}
                    </Text>
                  ) : null}
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint }}>Tap to flip back</Text>
                </Glass>
              )} />
          </Press>
          <View style={{ height: 14 }} />
          {flipped ? (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton coral label="Don't know yet"
                  onPress={() => {
                    void recordAttempt({
                      subject: q.subject, chapter: q.chapter, correct: false, source: 'revision',
                    });
                    setFlipped(false); setIndex((i) => i + 1);
                  }} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton label="I know this"
                  onPress={() => {
                    void recordAttempt({
                      subject: q.subject, chapter: q.chapter, correct: true, source: 'revision',
                    });
                    setKnown((k) => k + 1); setFlipped(false); setIndex((i) => i + 1);
                  }} />
              </View>
            </View>
          ) : (
            <PrimaryButton label="Reveal answer" onPress={() => setFlipped(true)} />
          )}
        </View>
      )}
      {done && (
        <Glass strong style={{ padding: 24, alignItems: 'center', gap: 12 }}>
          <ProgressRing
            progress={mode === 'practice'
              ? (answered ? score / answered : 0)
              : (items.length ? known / items.length : 0)}
            size={116}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>
              {mode === 'practice' ? `${score}/${answered}` : `${known}/${items.length}`}
            </Text>
          </ProgressRing>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>Revision set done</Text>
          <Text style={{
            fontFamily: FONT_BODY, fontSize: 14, color: t.muted,
            textAlign: 'center', lineHeight: 21,
          }}>
            Your weak-topic list above updates from these answers. Run another set,
            or check the syllabus tracker before exam day.
          </Text>
          <View style={{ alignSelf: 'stretch', gap: 10 }}>
            <PrimaryButton label="Another revision set" onPress={restart} />
            <PrimaryButton label="Exam countdown & syllabus" onPress={() => nav.push({ name: 'examPlan' })} />
            <PrimaryButton label="See my progress" onPress={() => nav.push({ name: 'progress' })} />
          </View>
        </Glass>
      )}
    </Screen>
  );
}

/* =====================================================================
   3. EXAM COUNTDOWN + SYLLABUS COMPLETION TRACKER
   ===================================================================== */
export function ExamPlanScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const { plan, ready, save } = useExamPlan();
  const [cls, setCls] = useState(profile.classLevel);
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [dateDraft, setDateDraft] = useState('');
  const [dateError, setDateError] = useState('');
  const subjects = useSubjects(cls);
  const examDate = plan.examDates[String(cls)] ?? '';
  const days = examDate ? daysUntil(examDate) : null;

  useEffect(() => { setDateDraft(examDate); setDateError(''); }, [cls, examDate]);

  const chapters = useFetch(() => api.chapters(cls), [cls]);
  const all = useMemo(
    () => (chapters.data ?? []).filter((c) => !isExcluded(c.subject) && !isExcluded(c.title)),
    [chapters.data]);
  const doneSet = useMemo(() => new Set(plan.completedChapters), [plan.completedChapters]);
  const doneCount = all.filter((c) => doneSet.has(chapterKey(cls, c.subject, c.title))).length;
  const pct = all.length ? Math.round((doneCount / all.length) * 100) : 0;
  const perSubject = useMemo(() => subjects.map((s) => {
    const rows = all.filter((c) => c.subject === s);
    const done = rows.filter((c) => doneSet.has(chapterKey(cls, c.subject, c.title))).length;
    return { subject: s, total: rows.length, done };
  }).filter((r) => r.total > 0), [subjects, all, doneSet, cls]);
  const visibleChapters = subject ? all.filter((c) => c.subject === subject) : all;

  const toggleChapter = (c: Chapter) => {
    const key = chapterKey(cls, c.subject, c.title);
    const next = doneSet.has(key)
      ? plan.completedChapters.filter((k) => k !== key)
      : [...plan.completedChapters, key];
    void save({ ...plan, completedChapters: next });
  };
  const saveDate = () => {
    const v = dateDraft.trim();
    if (v && daysUntil(v) === null) {
      setDateError('Use YYYY-MM-DD, for example 2027-02-15.');
      return;
    }
    setDateError('');
    void save({ ...plan, examDates: { ...plan.examDates, [String(cls)]: v } });
  };
  const quickDate = (addDays: number) => {
    const d = new Date(Date.now() + addDays * 86_400_000);
    const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    setDateDraft(v); setDateError('');
    void save({ ...plan, examDates: { ...plan.examDates, [String(cls)]: v } });
  };

  return (
    <Screen title="Exam countdown"
      subtitle="Set your exam date and tick off chapters as you finish them."
      onBack={nav.pop} onRefresh={chapters.refresh} refreshing={chapters.refreshing}>
      <Text style={[styles.filterLabel, { color: t.muted }]}>Class</Text>
      <View style={[styles.wrapRow, { marginBottom: 16 }]}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
          <Chip key={c} label={`${c}`} active={cls === c}
            onPress={() => { setCls(c); setSubject(undefined); }} />
        ))}
      </View>

      <Glass strong style={{ padding: 22, gap: 12, marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <ProgressRing progress={all.length ? doneCount / all.length : 0} size={92}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>{pct}%</Text>
          </ProgressRing>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>
              {!ready ? 'Loading your plan…'
                : days === null ? `Class ${cls} exam date not set`
                : days > 1 ? `${days} days to your Class ${cls} exam`
                : days === 1 ? 'Your exam is tomorrow'
                : days === 0 ? 'Your exam is today. All the best!'
                : `Exam date passed ${Math.abs(days)} day${days === -1 ? '' : 's'} ago`}
            </Text>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
              {examDate ? `${prettyDate(examDate)} · ` : ''}
              Syllabus {doneCount}/{all.length} chapters complete ({pct}%).
              {days !== null && days > 0 && all.length > doneCount
                ? ` About ${Math.ceil((all.length - doneCount) / days)} chapter${Math.ceil((all.length - doneCount) / days) === 1 ? '' : 's'} a day finishes the syllabus in time.`
                : ''}
            </Text>
          </View>
        </View>
        <Field label={`Class ${cls} exam date (YYYY-MM-DD)`} value={dateDraft}
          onChangeText={setDateDraft} placeholder="2027-02-15"
          error={dateError || undefined} returnKeyType="done" onSubmitEditing={saveDate} />
        <View style={styles.wrapRow}>
          <Chip label="In 30 days" active={false} onPress={() => quickDate(30)} />
          <Chip label="In 60 days" active={false} onPress={() => quickDate(60)} />
          <Chip label="In 90 days" active={false} onPress={() => quickDate(90)} />
          {examDate ? (
            <Chip label="Clear date" active={false}
              onPress={() => { setDateDraft(''); void save({ ...plan, examDates: { ...plan.examDates, [String(cls)]: '' } }); }} />
          ) : null}
        </View>
        <PrimaryButton label="Save exam date" onPress={saveDate} />
        <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint, lineHeight: 17 }}>
          Saved on this device and synced to your account when signed in.
        </Text>
      </Glass>

      {perSubject.length > 0 && (
        <>
          <SectionTitle>Syllabus by subject</SectionTitle>
          <View style={styles.tileGrid}>
            {perSubject.map((row, i) => (
              <Rise key={row.subject} index={i}
                style={{ width: layout.mobile ? '100%' : colWidth(layout.desktop ? 3 : 2) }}>
                <Press label={`Show ${row.subject} chapters`}
                  onPress={() => setSubject(subject === row.subject ? undefined : row.subject)} shine>
                  <Glass style={{ padding: 16, gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      {React.createElement(subjectIcon(row.subject), { size: 20, color: t.mint })}
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, flex: 1 }}>
                        {row.subject}
                      </Text>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.muted }}>
                        {row.done}/{row.total}
                      </Text>
                    </View>
                    <AnimatedBar progress={row.total ? row.done / row.total : 0} />
                  </Glass>
                </Press>
              </Rise>
            ))}
          </View>
        </>
      )}

      <SectionTitle>{subject ? `${subject} chapters` : 'Chapter checklist'}</SectionTitle>
      <View style={[styles.wrapRow, { marginBottom: 14 }]}>
        <Chip label="All subjects" active={!subject} onPress={() => setSubject(undefined)} />
        {subjects.map((s) => (
          <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
        ))}
      </View>
      {chapters.loading && <><Skeleton /><Skeleton /><Skeleton /></>}
      {chapters.error && <ErrorState message={chapters.error} onRetry={chapters.retry} />}
      {!chapters.loading && !chapters.error && visibleChapters.length === 0 && (
        <EmptyState title="No chapters to tick off here"
          body={`Class ${cls}${subject ? ` ${subject}` : ''} has no published chapter list in the curriculum data yet.`}
          actionLabel="Show all subjects" onAction={() => setSubject(undefined)} />
      )}
      {visibleChapters.map((c, i) => {
        const done = doneSet.has(chapterKey(cls, c.subject, c.title));
        return (
          <Rise key={`${c.subject}-${c.n ?? i}-${c.title}`} index={i % 8}>
            <Press label={`${done ? 'Mark not complete' : 'Mark complete'}: ${c.title}`}
              onPress={() => toggleChapter(c)}>
              <Glass style={[styles.rowCard, { marginBottom: 10 }, done ? { borderColor: t.mint } : null]}>
                <View style={[styles.checkBox, {
                  backgroundColor: done ? t.mint : 'transparent', borderColor: done ? t.mint : t.border,
                }]}>
                  {done && <Check size={18} color={t.onAccent} />}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{
                    fontFamily: FONT_SEMI, fontSize: 15, color: done ? t.muted : t.ink,
                    textDecorationLine: done ? 'line-through' : 'none',
                  }}>
                    {c.n ? `${c.n}. ` : ''}{c.title}
                  </Text>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                    {c.subject}{done ? ' · complete' : ''}
                  </Text>
                </View>
                <ListChecks size={20} color={done ? t.mint : t.faint} />
              </Glass>
            </Press>
          </Rise>
        );
      })}
      <View style={{ height: 8 }} />
      <PrimaryButton label="Revise weak topics" onPress={() => nav.push({ name: 'revision' })} />
      <View style={{ height: 10 }} />
      <PrimaryButton label="Previous-year papers" onPress={() => nav.push({ name: 'paperMode' })} />
    </Screen>
  );
}

/* ---------------- home widgets ---------------- */
export function ExamCountdownCard({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const { plan, ready } = useExamPlan();
  const cls = profile.classLevel;
  const examDate = plan.examDates[String(cls)] ?? '';
  const days = examDate ? daysUntil(examDate) : null;
  const chapters = useFetch(() => api.chapters(cls), [cls]);
  const all = chapters.data ?? [];
  const doneSet = new Set(plan.completedChapters);
  const doneCount = all.filter((c) => doneSet.has(chapterKey(cls, c.subject, c.title))).length;
  const pct = all.length ? Math.round((doneCount / all.length) * 100) : 0;
  return (
    <Press onPress={() => nav.push({ name: 'examPlan' })} label="Exam countdown and syllabus tracker" shine tilt>
      <Glass strong style={[styles.widgetCard, { borderColor: t.ice }]}>
        <CalendarClock size={30} color={t.ice} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>
            {!ready ? 'Exam countdown'
              : days === null ? 'Set your exam date'
              : days > 1 ? `${days} days to your exam`
              : days === 1 ? 'Exam tomorrow'
              : days === 0 ? 'Exam today — all the best!'
              : 'Exam date passed — set the next one'}
          </Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            {examDate ? `${prettyDate(examDate)} · ` : `Class ${cls} · `}
            syllabus {pct}% complete ({doneCount}/{all.length} chapters)
          </Text>
          <View style={{ marginTop: 8 }}>
            <AnimatedBar progress={all.length ? doneCount / all.length : 0} color={t.ice} height={7} />
          </View>
        </View>
        <ChevronRight size={20} color={t.faint} />
      </Glass>
    </Press>
  );
}

export function RevisionCard({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const { attempts } = useAllAttempts();
  const weak = useMemo(() => weakTopics(attempts), [attempts]);
  const top = weak.subjects[0];
  return (
    <Press onPress={() => nav.push({ name: 'revision' })} label="Revision: weak topics" shine tilt>
      <Glass style={styles.widgetCard}>
        <Crosshair size={28} color={t.coral} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>Revision</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            {top
              ? `Weakest right now: ${top.subject} at ${Math.round(top.accuracy * 100)}%. Targeted set ready.`
              : 'Answer a few questions and revision will target your weak topics.'}
          </Text>
        </View>
        <ChevronRight size={20} color={t.faint} />
      </Glass>
    </Press>
  );
}

const styles = StyleSheet.create({
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  filterLabel: { fontFamily: FONT_MED, fontSize: 13, marginBottom: 8, marginTop: 6 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  paperCard: { padding: 16, gap: 14, marginBottom: 12 },
  mockMeta: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginBottom: 10, gap: 12,
  },
  paletteBtn: {
    width: 44, height: 44, borderRadius: 14, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  option: {
    minHeight: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  flashFace: {
    flex: 1, padding: 26, alignItems: 'center', justifyContent: 'center', gap: 14,
  },
  checkBox: {
    width: 30, height: 30, borderRadius: 10, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  widgetCard: {
    flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, marginBottom: 12,
  },
});
