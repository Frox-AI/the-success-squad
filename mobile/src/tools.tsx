import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './text';
import {
  Accessibility, Award, BarChart3, Bell, BookOpen, Calculator, CalendarDays,
  Check, Download, FlaskConical, Globe2, HelpCircle, Keyboard, ListChecks,
  MessageCircleQuestion, Repeat, Ruler, Sigma, Sparkles, Timer, Trash2,
  Trophy, Users, Vote, WifiOff, type LucideIcon,
} from 'lucide-react-native';
import { api, type PlannerTask } from './api';
import { useStore } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI,
  Glass, Press, PrimaryButton, Rise, Screen, SectionTitle, Skeleton,
  useFetch, useLayout, useSubjects,
} from './components';
import { AnimatedBar, colWidth } from './motion';
import { Notice, SmallButton, StatPill, ToolCard, errText, toolStyles } from './toolkit';
import { fmtDay, fmtWhen } from './social';
import type { Nav, Route } from './nav';

/* ---------------- More tools hub ---------------- */
const TOOLS: [string, string, LucideIcon, Route][] = [
  ['Study planner', 'Tasks, due dates and reminders', ListChecks, { name: 'planner' }],
  ['Focus timer', 'Pomodoro 25/5, your way', Timer, { name: 'focus' }],
  ['Formula bank', 'Every formula by class & subject', Sigma, { name: 'formulas' }],
  ['Word of the day', 'Daily word + dictionary search', BookOpen, { name: 'dictionary' }],
  ['Calculators', 'Scientific, percentage, grades', Calculator, { name: 'calculators' }],
  ['Unit converter', 'Length, mass, temperature & more', Ruler, { name: 'converter' }],
  ['Periodic table', 'All elements, tap for detail', FlaskConical, { name: 'periodic' }],
  ['Geography quiz', 'Capitals, rivers, maps in words', Globe2, { name: 'geoQuiz' }],
  ['Typing test', 'Speed and accuracy in a minute', Keyboard, { name: 'typing' }],
  ['Certificates', 'Earn and share your certificates', Award, { name: 'certificates' }],
  ['Badges & streak', 'XP level, badges, streak freeze', Trophy, { name: 'badges' }],
  ['Parent view', 'Progress summary + share link', Users, { name: 'parent' }],
  ['Doubt inbox', 'Ask Sir, get answers here', MessageCircleQuestion, { name: 'doubts' }],
  ['Community polls', 'Vote with the squad', Vote, { name: 'polls' }],
  ['Events', 'Tests, workshops and meetups', CalendarDays, { name: 'events' }],
  ['Offline packs', 'Download bundles for offline study', WifiOff, { name: 'offline' }],
  ['Accessibility', 'Font size, dyslexia, contrast, PIN lock', Accessibility, { name: 'accessibility' }],
  ['Help & FAQ', 'Answers about the app', HelpCircle, { name: 'help' }],
];

export function ToolsScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const colors = [t.mint, t.coral, t.ice];
  return (
    <Screen title="More tools"
      subtitle={`Planner, focus, formulas, quizzes and more — tuned for Class ${profile.classLevel}.`}
      onBack={nav.pop}>
      <View style={toolStyles.tileGrid}>
        {TOOLS.map(([title, body, icon, route], i) => (
          <Rise key={title} index={i % 10}
            style={{ width: layout.mobile ? colWidth(2) : colWidth(layout.desktop ? 4 : 3) }}>
            <ToolCard icon={icon} title={title} body={body} color={colors[i % 3]}
              onPress={() => nav.push(route)} />
          </Rise>
        ))}
      </View>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint, marginTop: 8, lineHeight: 19 }}>
        Tools that need the server say so honestly if it is unreachable — calculators,
        converter and typing work fully offline.
      </Text>
    </Screen>
  );
}

/* ---------------- Planner + reminders ---------------- */
export function PlannerScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const [tasks, setTasks] = useState<PlannerTask[]>([]);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [due, setDue] = useState('');
  const [priority, setPriority] = useState('normal');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const subjects = useSubjects(profile.classLevel);
  const data = useFetch(async () => {
    const [tasksRes, reminders] = await Promise.all([
      api.plannerTasks(),
      api.reminders().catch(() => []),
    ]);
    return { tasks: tasksRes, reminders };
  }, []);
  useEffect(() => { if (data.data) setTasks(data.data.tasks); }, [data.data]);

  const add = async () => {
    if (!title.trim()) { setNotice('Write the task first.'); return; }
    const dueDate = due.trim() ? new Date(`${due.trim()}T23:59:00`).toISOString() : undefined;
    if (due.trim() && Number.isNaN(new Date(dueDate as string).getTime())) {
      setNotice('Due date must look like 2026-12-20.');
      return;
    }
    setBusy(true); setNotice('');
    try {
      const r = await api.plannerCreate({
        title: title.trim(), subject: subject || undefined, dueDate, priority,
      });
      setTasks((all) => [r.task, ...all]);
      setTitle(''); setDue('');
    } catch (e) {
      setNotice(errText(e, 'Task did not save.'));
    } finally { setBusy(false); }
  };
  const toggle = async (task: PlannerTask) => {
    const next = { ...task, done: !task.done };
    setTasks((all) => all.map((x) => (x.id === task.id ? next : x)));
    try { await api.plannerDone(task.id, next.done); }
    catch (e) {
      setTasks((all) => all.map((x) => (x.id === task.id ? task : x)));
      setNotice(errText(e, 'Could not save.'));
    }
  };
  const remove = async (task: PlannerTask) => {
    try {
      await api.plannerDelete(task.id);
      setTasks((all) => all.filter((x) => x.id !== task.id));
    } catch (e) { setNotice(errText(e, 'Delete did not work.')); }
  };
  const open = tasks.filter((x) => !x.done);
  const done = tasks.filter((x) => x.done);
  const row = (task: PlannerTask) => (
    <Glass key={task.id} strong={!!task.done} style={styles.taskRow}>
      <Press onPress={() => toggle(task)} label={task.done ? `Reopen ${task.title}` : `Finish ${task.title}`}>
        <View style={[styles.checkbox, {
          backgroundColor: task.done ? t.mint : 'transparent',
          borderColor: task.done ? t.mint : t.border,
        }]}>
          {task.done && <Check size={18} color={t.onAccent} />}
        </View>
      </Press>
      <View style={{ flex: 1 }}>
        <Text style={{
          fontFamily: FONT_SEMI, fontSize: 15, color: t.ink,
          textDecorationLine: task.done ? 'line-through' : 'none',
        }}>
          {task.title}
        </Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
          {[task.subject, task.dueDate ? fmtDay(task.dueDate) : null,
            task.priority === 'high' ? 'High priority' : null].filter(Boolean).join(' · ') || 'No due date'}
        </Text>
      </View>
      <Press onPress={() => remove(task)} label={`Delete ${task.title}`}>
        <View style={[styles.iconBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
          <Trash2 size={17} color={t.danger} />
        </View>
      </Press>
    </Glass>
  );
  return (
    <Screen title="Study planner" subtitle="Plan it, tick it off, repeat."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {(data.data?.reminders.length ?? 0) > 0 && (
        <>
          <SectionTitle>Reminders</SectionTitle>
          <Glass strong style={{ padding: 16, gap: 10, marginBottom: 6 }}>
            {data.data?.reminders.map((r) => (
              <View key={r.id} style={toolStyles.rowCenter}>
                <Bell size={17} color={t.coral} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>{r.title}</Text>
                  {(r.body || r.at || r.dueDate) ? (
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                      {[r.body, fmtWhen(r.at ?? r.dueDate)].filter(Boolean).join(' · ')}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </Glass>
        </>
      )}
      <Glass strong style={{ padding: 18, gap: 4, marginTop: 12 }}>
        <Field label="New task" value={title} onChangeText={setTitle}
          placeholder="e.g. Revise trigonometry identities" returnKeyType="done" onSubmitEditing={add} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
          <Chip label="Any subject" active={!subject} onPress={() => setSubject('')} />
          {subjects.map((s) => (
            <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
          ))}
        </ScrollView>
        <View style={toolStyles.wrapRow}>
          {['low', 'normal', 'high'].map((p) => (
            <Chip key={p} label={`${p[0].toUpperCase()}${p.slice(1)} priority`}
              active={priority === p} onPress={() => setPriority(p)} />
          ))}
        </View>
        <View style={{ height: 12 }} />
        <Field label="Due date (YYYY-MM-DD, optional)" value={due} onChangeText={setDue}
          placeholder="2026-12-20" autoCapitalize="none" />
        <PrimaryButton label="Add task" loading={busy} onPress={add} />
        <Notice text={notice} tone="error" />
      </Glass>
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && tasks.length === 0 && (
        <EmptyState title="Planner is empty" body="Add your first study task above." />
      )}
      {open.length > 0 && <SectionTitle>{`To do · ${open.length}`}</SectionTitle>}
      <View style={{ gap: 10 }}>{open.map(row)}</View>
      {done.length > 0 && <SectionTitle>{`Done · ${done.length}`}</SectionTitle>}
      <View style={{ gap: 10 }}>{done.map(row)}</View>
    </Screen>
  );
}

/* ---------------- Focus timer (Pomodoro) ---------------- */
export function FocusScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const [focusMin, setFocusMin] = useState(25);
  const [breakMin, setBreakMin] = useState(5);
  const [custom, setCustom] = useState('');
  const [phase, setPhase] = useState<'focus' | 'break'>('focus');
  const [seconds, setSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [cycles, setCycles] = useState(0);
  const [notice, setNotice] = useState('');
  const stats = useFetch(() => api.focusStats(), []);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => { if (!running) setSeconds((phase === 'focus' ? focusMin : breakMin) * 60); },
    [focusMin, breakMin, phase, running]);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);
  useEffect(() => {
    if (!running || seconds > 0) return;
    setRunning(false);
    if (phaseRef.current === 'focus') {
      setCycles((c) => c + 1);
      setNotice(`Focus session done — ${focusMin} minutes logged. Take your break.`);
      api.focusSession({ minutes: focusMin, mode: 'pomodoro' })
        .then(() => stats.refresh())
        .catch(() => setNotice('Session finished. Logging to the server failed — your timer still counts here.'));
      setPhase('break');
    } else {
      setNotice('Break over. Ready for the next focus round?');
      setPhase('focus');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seconds, running]);

  const total = (phase === 'focus' ? focusMin : breakMin) * 60;
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  const applyCustom = () => {
    const n = Math.round(Number(custom));
    if (!n || n < 1 || n > 180) { setNotice('Custom focus must be 1–180 minutes.'); return; }
    setFocusMin(n); setCustom(''); setNotice('');
  };
  return (
    <Screen title="Focus timer" subtitle="Pomodoro: focus hard, rest properly."
      onBack={nav.pop} onRefresh={stats.refresh} refreshing={stats.refreshing}>
      <Glass strong style={{ padding: 24, alignItems: 'center', gap: 12 }}>
        <Text style={{
          fontFamily: FONT_SEMI, fontSize: 13,
          color: phase === 'focus' ? t.mint : t.ice,
        }}>
          {phase === 'focus' ? 'FOCUS' : 'BREAK'} · round {cycles + 1}
        </Text>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 64, color: t.ink }}>
          {mm}:{ss}
        </Text>
        <View style={{ alignSelf: 'stretch' }}>
          <AnimatedBar progress={total ? 1 - seconds / total : 0}
            color={phase === 'focus' ? t.mint : t.ice} height={12} />
        </View>
        <View style={[toolStyles.rowCenter, { marginTop: 6 }]}>
          <SmallButton label={running ? 'Pause' : seconds < total ? 'Resume' : 'Start'}
            onPress={() => setRunning((r) => !r)} coral={phase === 'break'} />
          <SmallButton label="Reset" onPress={() => { setRunning(false); setSeconds(total); }} />
          <SmallButton label={phase === 'focus' ? 'Skip to break' : 'Skip break'}
            onPress={() => { setRunning(false); setPhase(phase === 'focus' ? 'break' : 'focus'); }} />
        </View>
        <Notice text={notice} />
      </Glass>

      <SectionTitle>Focus length</SectionTitle>
      <View style={toolStyles.wrapRow}>
        {[15, 25, 40, 50].map((m) => (
          <Chip key={m} label={`${m} min`} active={focusMin === m}
            onPress={() => { setFocusMin(m); setRunning(false); }} />
        ))}
      </View>
      <View style={{ height: 12 }} />
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label="Custom focus (minutes)" value={custom} onChangeText={setCustom}
            placeholder="e.g. 35" keyboardType="number-pad" returnKeyType="done"
            onSubmitEditing={applyCustom} />
        </View>
        <View style={{ marginBottom: 14 }}>
          <SmallButton label="Set" onPress={applyCustom} />
        </View>
      </View>
      <SectionTitle>Break length</SectionTitle>
      <View style={toolStyles.wrapRow}>
        {[5, 10, 15].map((m) => (
          <Chip key={m} label={`${m} min`} active={breakMin === m}
            onPress={() => { setBreakMin(m); setRunning(false); }} />
        ))}
      </View>

      <SectionTitle>Your focus</SectionTitle>
      {stats.loading && <Skeleton height={80} />}
      {stats.error ? (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
          Focus stats are unavailable right now ({stats.error}). The timer works regardless.
        </Text>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <StatPill label="Minutes today" value={`${stats.data?.todayMinutes ?? 0}`} />
          <StatPill label="Total minutes" value={`${stats.data?.totalMinutes ?? 0}`} />
          <StatPill label="Sessions" value={`${stats.data?.sessions ?? 0}`} />
          <StatPill label="Rounds this visit" value={`${cycles}`} />
        </View>
      )}
    </Screen>
  );
}

/* ---------------- Formula bank ---------------- */
export function FormulasScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const [cls, setCls] = useState<number | undefined>(profile.classLevel);
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState('');
  const subjects = useSubjects(cls ?? profile.classLevel);
  const data = useFetch(() => api.formulas(cls, subject), [cls, subject]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = data.data ?? [];
    return q ? all.filter((f) => `${f.title} ${f.formula} ${f.subject ?? ''} ${f.note ?? ''} ${f.example ?? ''}`.toLowerCase().includes(q)) : all;
  }, [data.data, query]);
  return (
    <Screen title="Formula bank" subtitle="Revise formulas by class and subject."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
        <Chip label="All classes" active={cls === undefined} onPress={() => setCls(undefined)} />
        {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
          <Chip key={c} label={`Class ${c}`} active={cls === c} onPress={() => setCls(c)} />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
        <Chip label="All subjects" active={!subject} onPress={() => setSubject(undefined)} />
        {subjects.map((s) => (
          <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
        ))}
      </ScrollView>
      <Field label="Search formulas" value={query} onChangeText={setQuery}
        placeholder="e.g. area, speed, quadratic…" returnKeyType="search" />
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && shown.length === 0 && (
        <EmptyState title="No formulas here yet"
          body="Try another class or subject — the bank is still growing." />
      )}
      <View style={toolStyles.tileGrid}>
        {shown.map((f, i) => (
          <Rise key={f.id ?? `${f.title}-${i}`} index={i % 10}
            style={{ width: layout.mobile ? '100%' : colWidth(layout.desktop ? 3 : 2) }}>
            <Glass strong style={{ padding: 18, gap: 8, marginBottom: 12, height: '100%' }}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.coral }}>
                {[f.subject, f.classLevel ? `Class ${f.classLevel}` : null].filter(Boolean).join(' · ')}
              </Text>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink }}>{f.title}</Text>
              <View style={[styles.formulaBox, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 17, color: t.mint, lineHeight: 24 }}>
                  {f.formula}
                </Text>
              </View>
              {f.note ? (
                <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>{f.note}</Text>
              ) : null}
              {f.example ? (
                <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
                  Example: {f.example}
                </Text>
              ) : null}
            </Glass>
          </Rise>
        ))}
      </View>
    </Screen>
  );
}

/* ---------------- Word of the day + dictionary ---------------- */
export function DictionaryScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Awaited<ReturnType<typeof api.dictionary>> | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const wod = useFetch(() => api.wordOfDay(), []);
  const search = async () => {
    if (!query.trim()) return;
    setBusy(true); setNotice('');
    try { setResults(await api.dictionary(query.trim())); }
    catch (e) { setNotice(errText(e, 'Dictionary search failed.')); setResults(null); }
    finally { setBusy(false); }
  };
  const wordCard = (
    w: { word: string; meaning?: string; definition?: string; partOfSpeech?: string; example?: string; pronunciation?: string },
    big?: boolean,
  ) => (
    <Glass key={w.word} strong={big} style={{ padding: 20, gap: 6, marginBottom: 12 }}>
      <View style={toolStyles.rowCenter}>
        <Sparkles size={19} color={t.coral} />
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: big ? 28 : 20, color: t.ink }}>
          {w.word}
        </Text>
        {w.partOfSpeech ? (
          <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.ice }}>{w.partOfSpeech}</Text>
        ) : null}
      </View>
      {w.pronunciation ? (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint }}>{w.pronunciation}</Text>
      ) : null}
      <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.ink, lineHeight: 22 }}>
        {w.meaning ?? w.definition ?? 'Meaning coming soon.'}
      </Text>
      {w.example ? (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
          “{w.example}”
        </Text>
      ) : null}
    </Glass>
  );
  return (
    <Screen title="Word of the day" subtitle="One new word daily, plus dictionary search."
      onBack={nav.pop} onRefresh={wod.refresh} refreshing={wod.refreshing}>
      {wod.loading && <Skeleton height={140} />}
      {wod.error && <ErrorState message={wod.error} onRetry={wod.retry} />}
      {wod.data && wordCard(wod.data, true)}
      <SectionTitle>Dictionary</SectionTitle>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label="Search a word" value={query} onChangeText={setQuery}
            placeholder="e.g. curious" autoCapitalize="none" returnKeyType="search"
            onSubmitEditing={search} />
        </View>
        <View style={{ marginBottom: 14 }}>
          <SmallButton label={busy ? 'Searching…' : 'Search'} onPress={search} disabled={busy} />
        </View>
      </View>
      <Notice text={notice} tone="error" />
      {results !== null && results.length === 0 && (
        <EmptyState title="No match found" body="Check the spelling, or try a simpler form of the word." />
      )}
      {results?.map((w) => wordCard(w))}
    </Screen>
  );
}

export { BarChart3, Download, Repeat };

const styles = StyleSheet.create({
  keyBtn: {
    minWidth: 52, minHeight: 48, paddingHorizontal: 10, borderRadius: 13,
    borderWidth: 1, alignItems: 'center', justifyContent: 'center',
  },
  taskRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16,
  },
  checkbox: {
    width: 44, height: 44, borderRadius: 14, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  iconBtn: {
    width: 44, height: 44, borderRadius: 13, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  formulaBox: { padding: 14, borderRadius: 14, borderWidth: 1 },
});

/* ---------------- Calculators (local) ---------------- */
function evalExpr(expr: string): number {
  // Safe recursive-descent evaluator: numbers, + - * / ^ % ( ) and
  // functions sin cos tan log ln sqrt, constants pi e. No eval().
  const src = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\s+/g, '');
  let i = 0;
  const peek = () => src[i];
  const eat = (c: string) => { if (src[i] === c) { i += 1; return true; } return false; };
  function parseExpr(): number {
    let v = parseTerm();
    for (;;) {
      if (eat('+')) v += parseTerm();
      else if (eat('-')) v -= parseTerm();
      else return v;
    }
  }
  function parseTerm(): number {
    let v = parsePower();
    for (;;) {
      if (eat('*')) v *= parsePower();
      else if (eat('/')) v /= parsePower();
      else if (eat('%')) v %= parsePower();
      else return v;
    }
  }
  function parsePower(): number {
    const base = parseUnary();
    if (eat('^')) return base ** parsePower();
    return base;
  }
  function parseUnary(): number {
    if (eat('-')) return -parseUnary();
    if (eat('+')) return parseUnary();
    return parseAtom();
  }
  function parseAtom(): number {
    if (eat('(')) { const v = parseExpr(); if (!eat(')')) throw new Error('Missing )'); return v; }
    const fnMatch = /^(sin|cos|tan|log|ln|sqrt|abs)/.exec(src.slice(i));
    if (fnMatch) {
      i += fnMatch[1].length;
      const arg = parseAtom();
      const rad = (arg * Math.PI) / 180;
      switch (fnMatch[1]) {
        case 'sin': return Math.sin(rad);
        case 'cos': return Math.cos(rad);
        case 'tan': return Math.tan(rad);
        case 'log': return Math.log10(arg);
        case 'ln': return Math.log(arg);
        case 'sqrt': return Math.sqrt(arg);
        default: return Math.abs(arg);
      }
    }
    if (src.startsWith('pi', i)) { i += 2; return Math.PI; }
    if (peek() === 'e') { i += 1; return Math.E; }
    const numMatch = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i));
    if (!numMatch) throw new Error(`Unexpected "${peek() ?? 'end'}"`);
    i += numMatch[1].length;
    return Number(numMatch[1]);
  }
  const value = parseExpr();
  if (i < src.length) throw new Error(`Unexpected "${src[i]}"`);
  if (!Number.isFinite(value)) throw new Error('Result is not a finite number');
  return Math.round(value * 1e10) / 1e10;
}

export function CalculatorsScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const [tab, setTab] = useState<'scientific' | 'percent' | 'grades'>('scientific');
  const [expr, setExpr] = useState('');
  const [result, setResult] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  // percentage
  const [pctA, setPctA] = useState('');
  const [pctB, setPctB] = useState('');
  // grades: rows of subject marks/max/credits
  const [rows, setRows] = useState([
    { subject: 'English', marks: '', max: '100', credits: '1' },
    { subject: 'Mathematics', marks: '', max: '100', credits: '1' },
    { subject: 'Science', marks: '', max: '100', credits: '1' },
  ]);

  const calculate = () => {
    if (!expr.trim()) return;
    try {
      const v = evalExpr(expr);
      setResult(String(v));
      setHistory((h) => [`${expr} = ${v}`, ...h].slice(0, 8));
    } catch (e) {
      setResult(e instanceof Error ? e.message : 'Could not calculate that.');
    }
  };
  const keys = ['7', '8', '9', '÷', '(', '4', '5', '6', '×', ')',
    '1', '2', '3', '−', '^', '0', '.', 'pi', '+', '%',
    'sin(', 'cos(', 'tan(', 'sqrt(', 'log('];
  const gradeRows = rows.map((r) => {
    const marks = Number(r.marks); const max = Number(r.max) || 100;
    const credits = Number(r.credits) || 1;
    const pct = r.marks === '' ? null : (marks / max) * 100;
    const points = pct === null ? null : pct >= 90 ? 10 : pct >= 80 ? 9 : pct >= 70 ? 8
      : pct >= 60 ? 7 : pct >= 50 ? 6 : pct >= 40 ? 5 : pct >= 33 ? 4 : 0;
    const grade = pct === null ? '—' : pct >= 90 ? 'A1' : pct >= 80 ? 'A2' : pct >= 70 ? 'B1'
      : pct >= 60 ? 'B2' : pct >= 50 ? 'C1' : pct >= 40 ? 'C2' : pct >= 33 ? 'D' : 'E';
    return { ...r, pct, points, grade, creditsNum: credits };
  });
  const graded = gradeRows.filter((r) => r.points !== null);
  const cgpa = graded.length
    ? graded.reduce((sum, r) => sum + (r.points ?? 0) * r.creditsNum, 0)
      / graded.reduce((sum, r) => sum + r.creditsNum, 0)
    : null;
  const overallPct = graded.length
    ? graded.reduce((sum, r) => sum + (r.pct ?? 0), 0) / graded.length : null;
  const a = Number(pctA); const b = Number(pctB);

  return (
    <Screen title="Calculators" subtitle="Scientific, percentage and grade tools — fully offline."
      onBack={nav.pop}>
      <View style={[toolStyles.wrapRow, { marginBottom: 16 }]}>
        <Chip label="Scientific" active={tab === 'scientific'} onPress={() => setTab('scientific')} />
        <Chip label="Percentage" active={tab === 'percent'} onPress={() => setTab('percent')} />
        <Chip label="GPA / grades" active={tab === 'grades'} onPress={() => setTab('grades')} />
      </View>

      {tab === 'scientific' && (
        <Glass strong style={{ padding: 20, gap: 12 }}>
          <Field label="Expression" value={expr} onChangeText={setExpr}
            placeholder="e.g. sqrt(144) + 3^2 × sin(30)" autoCapitalize="none"
            returnKeyType="done" onSubmitEditing={calculate} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {keys.map((k) => (
              <Press key={k} onPress={() => setExpr((e) => e + k)} label={`Insert ${k}`}>
                <View style={[styles.keyBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>{k}</Text>
                </View>
              </Press>
            ))}
            <Press onPress={() => setExpr((e) => e.slice(0, -1))} label="Backspace">
              <View style={[styles.keyBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.coral }}>⌫</Text>
              </View>
            </Press>
            <Press onPress={() => { setExpr(''); setResult(''); }} label="Clear">
              <View style={[styles.keyBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.coral }}>C</Text>
              </View>
            </Press>
          </View>
          <PrimaryButton label="Calculate" onPress={calculate} />
          {result ? (
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 30, color: t.mint, textAlign: 'center' }}>
              {result}
            </Text>
          ) : null}
          <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted, lineHeight: 18 }}>
            Trig uses degrees. Supports + − × ÷ ^ % ( ), sin cos tan log ln sqrt, pi and e.
          </Text>
          {history.length > 0 && (
            <>
              <SectionTitle>History</SectionTitle>
              {history.map((h, i) => (
                <Text key={i} style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>{h}</Text>
              ))}
            </>
          )}
        </Glass>
      )}

      {tab === 'percent' && (
        <Glass strong style={{ padding: 20, gap: 6 }}>
          <Field label="First number (A)" value={pctA} onChangeText={setPctA}
            placeholder="e.g. 45" keyboardType="decimal-pad" />
          <Field label="Second number (B)" value={pctB} onChangeText={setPctB}
            placeholder="e.g. 60" keyboardType="decimal-pad" />
          {pctA !== '' && pctB !== '' && Number.isFinite(a) && Number.isFinite(b) ? (
            <View style={{ gap: 10, marginTop: 6 }}>
              {[
                [`${a} is what % of ${b}?`, b !== 0 ? `${((a / b) * 100).toFixed(2)}%` : '—'],
                [`${a}% of ${b}`, `${((a / 100) * b).toFixed(2)}`],
                [`Increase ${b} by ${a}%`, `${(b * (1 + a / 100)).toFixed(2)}`],
                [`Decrease ${b} by ${a}%`, `${(b * (1 - a / 100)).toFixed(2)}`],
                [`Change from ${a} to ${b}`, a !== 0 ? `${(((b - a) / a) * 100).toFixed(2)}%` : '—'],
              ].map(([label, value]) => (
                <View key={label} style={[toolStyles.rowCenter, { justifyContent: 'space-between' }]}>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, flex: 1 }}>{label}</Text>
                  <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.mint }}>{value}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
              Enter both numbers and every percentage answer appears here.
            </Text>
          )}
        </Glass>
      )}

      {tab === 'grades' && (
        <View style={{ gap: 12 }}>
          {gradeRows.map((r, i) => (
            <Glass key={i} style={{ padding: 16, gap: 10 }}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1.6 }}>
                  <Field label="Subject" value={r.subject}
                    onChangeText={(v) => setRows((all) => all.map((x, j) => (j === i ? { ...x, subject: v } : x)))}
                    placeholder="Subject" />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Marks" value={r.marks}
                    onChangeText={(v) => setRows((all) => all.map((x, j) => (j === i ? { ...x, marks: v } : x)))}
                    placeholder="85" keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="Out of" value={r.max}
                    onChangeText={(v) => setRows((all) => all.map((x, j) => (j === i ? { ...x, max: v } : x)))}
                    placeholder="100" keyboardType="decimal-pad" />
                </View>
                <View style={{ flex: 0.8 }}>
                  <Field label="Credits" value={r.credits}
                    onChangeText={(v) => setRows((all) => all.map((x, j) => (j === i ? { ...x, credits: v } : x)))}
                    placeholder="1" keyboardType="decimal-pad" />
                </View>
              </View>
              <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: t.muted }}>
                {r.pct === null ? 'Enter marks to see the grade.'
                  : `${r.pct.toFixed(1)}% · Grade ${r.grade} · ${r.points} points`}
              </Text>
            </Glass>
          ))}
          <View style={toolStyles.rowCenter}>
            <SmallButton label="Add subject"
              onPress={() => setRows((all) => [...all, { subject: '', marks: '', max: '100', credits: '1' }])} />
            {rows.length > 1 && (
              <SmallButton coral label="Remove last"
                onPress={() => setRows((all) => all.slice(0, -1))} />
            )}
          </View>
          {cgpa !== null && (
            <Glass strong style={{ padding: 20, gap: 8, alignItems: 'center' }}>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 34, color: t.mint }}>
                CGPA {cgpa.toFixed(2)}
              </Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
                Overall {overallPct?.toFixed(1)}% · approx {(cgpa * 9.5).toFixed(1)}% by the CBSE ×9.5 rule
              </Text>
            </Glass>
          )}
        </View>
      )}
    </Screen>
  );
}

/* ---------------- Unit converter (local) ---------------- */
type UnitDef = { label: string; toBase: number };
const UNITS: Record<string, { base: string; units: Record<string, UnitDef> }> = {
  Length: { base: 'm', units: {
    mm: { label: 'Millimetre', toBase: 0.001 }, cm: { label: 'Centimetre', toBase: 0.01 },
    m: { label: 'Metre', toBase: 1 }, km: { label: 'Kilometre', toBase: 1000 },
    in: { label: 'Inch', toBase: 0.0254 }, ft: { label: 'Foot', toBase: 0.3048 },
    mi: { label: 'Mile', toBase: 1609.344 },
  } },
  Mass: { base: 'kg', units: {
    mg: { label: 'Milligram', toBase: 0.000001 }, g: { label: 'Gram', toBase: 0.001 },
    kg: { label: 'Kilogram', toBase: 1 }, t: { label: 'Tonne', toBase: 1000 },
    lb: { label: 'Pound', toBase: 0.453592 }, oz: { label: 'Ounce', toBase: 0.0283495 },
  } },
  Area: { base: 'm²', units: {
    'cm²': { label: 'Square cm', toBase: 0.0001 }, 'm²': { label: 'Square metre', toBase: 1 },
    'km²': { label: 'Square km', toBase: 1e6 }, acre: { label: 'Acre', toBase: 4046.86 },
    ha: { label: 'Hectare', toBase: 10000 }, 'ft²': { label: 'Square foot', toBase: 0.092903 },
  } },
  Speed: { base: 'm/s', units: {
    'm/s': { label: 'Metres/sec', toBase: 1 }, 'km/h': { label: 'Km/hour', toBase: 1 / 3.6 },
    mph: { label: 'Miles/hour', toBase: 0.44704 }, knot: { label: 'Knot', toBase: 0.514444 },
  } },
  Volume: { base: 'L', units: {
    ml: { label: 'Millilitre', toBase: 0.001 }, L: { label: 'Litre', toBase: 1 },
    'm³': { label: 'Cubic metre', toBase: 1000 }, gal: { label: 'Gallon (US)', toBase: 3.78541 },
  } },
  Time: { base: 's', units: {
    s: { label: 'Second', toBase: 1 }, min: { label: 'Minute', toBase: 60 },
    h: { label: 'Hour', toBase: 3600 }, day: { label: 'Day', toBase: 86400 },
    week: { label: 'Week', toBase: 604800 },
  } },
};
const TEMP_UNITS = ['°C', '°F', 'K'];
const toCelsius = (v: number, u: string) => (u === '°F' ? ((v - 32) * 5) / 9 : u === 'K' ? v - 273.15 : v);
const fromCelsius = (c: number, u: string) => (u === '°F' ? (c * 9) / 5 + 32 : u === 'K' ? c + 273.15 : c);

export function ConverterScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const categories = [...Object.keys(UNITS), 'Temperature'];
  const [category, setCategory] = useState('Length');
  const [from, setFrom] = useState('km');
  const [to, setTo] = useState('m');
  const [value, setValue] = useState('1');
  const unitKeys = category === 'Temperature' ? TEMP_UNITS : Object.keys(UNITS[category].units);
  const pickCategory = (c: string) => {
    setCategory(c);
    const keys = c === 'Temperature' ? TEMP_UNITS : Object.keys(UNITS[c].units);
    setFrom(keys[0]); setTo(keys[1] ?? keys[0]);
  };
  const num = Number(value);
  let result: number | null = null;
  if (value !== '' && Number.isFinite(num)) {
    result = category === 'Temperature'
      ? fromCelsius(toCelsius(num, from), to)
      : (num * UNITS[category].units[from].toBase) / UNITS[category].units[to].toBase;
  }
  const fmt = (n: number) => {
    const abs = Math.abs(n);
    return abs !== 0 && (abs < 0.0001 || abs >= 1e9)
      ? n.toExponential(4) : String(Math.round(n * 1e6) / 1e6);
  };
  const unitChips = (selected: string, onPick: (u: string) => void) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8 }}>
      {unitKeys.map((u) => (
        <Chip key={u} label={category === 'Temperature' ? u : `${u} · ${UNITS[category].units[u].label}`}
          active={selected === u} onPress={() => onPick(u)} />
      ))}
    </ScrollView>
  );
  return (
    <Screen title="Unit converter" subtitle="Length, mass, area, speed, volume, time, temperature."
      onBack={nav.pop}>
      <View style={[toolStyles.wrapRow, { marginBottom: 16 }]}>
        {categories.map((c) => (
          <Chip key={c} label={c} active={category === c} onPress={() => pickCategory(c)} />
        ))}
      </View>
      <Glass strong style={{ padding: 20, gap: 12 }}>
        <Field label="Value" value={value} onChangeText={setValue}
          placeholder="1" keyboardType="decimal-pad" />
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>From</Text>
        {unitChips(from, setFrom)}
        <View style={{ alignItems: 'center' }}>
          <SmallButton label="⇅ Swap" onPress={() => { setFrom(to); setTo(from); }} />
        </View>
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>To</Text>
        {unitChips(to, setTo)}
        <View style={[styles.formulaBox, { backgroundColor: t.chip, borderColor: t.border, alignItems: 'center' }]}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: t.mint, textAlign: 'center' }}>
            {result === null ? 'Enter a value' : `${fmt(num)} ${from} = ${fmt(result)} ${to}`}
          </Text>
        </View>
      </Glass>
    </Screen>
  );
}
