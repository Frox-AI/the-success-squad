import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Switch, View } from 'react-native';
import { Text } from './text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Bell, Bookmark, Brain, Calculator, CalendarClock, CalendarDays, ChevronLeft,
  ChevronRight, ClipboardList, Download, FileText, Gamepad2, Layers, Library,
  LogIn, LogOut, NotebookPen, Radio, Search, Settings as SettingsIcon, ShieldCheck, Sparkles,
  Crosshair, SpellCheck, Timer, TrendingUp, Trophy, UserRound, Users, Video, type LucideIcon,
} from 'lucide-react-native';
import { api, isStaff, type SiteFeatureKey } from './api';
import { useSite } from './site';
import { APP_VERSION } from './version';
import { useStore, type MotionMode, type ThemeMode } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI,
  Glass, Press, PrimaryButton, QuestionCard, Rise, Screen, SectionTitle, Skeleton,
  useFetch, useLayout, useSubjects,
} from './components';
import { AnimatedBar, ProgressRing, colWidth } from './motion';
import { recordAttempt } from './features';
import { GAME_CATALOG } from './games';
import { formatClock, useBest } from './games/shared';
import { InstallButton } from './screens1';
import { LeaderboardOptInRow } from './social';
import type { Nav } from './nav';

/* ---------------- Mock test (attempts feed Progress) ---------------- */
export function MockScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [started, setStarted] = useState(false);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [seconds, setSeconds] = useState(600);
  const [finished, setFinished] = useState(false);
  const mockSubjects = useSubjects(profile.classLevel);
  const data = useFetch(
    () => api.questions({ class: profile.classLevel, subject, per: 10 }),
    [profile.classLevel, subject]);
  const items = useMemo(
    () => (data.data?.items.filter((q) => q.options_en?.length >= 2) ?? []).slice(0, 10),
    [data.data]);

  useEffect(() => {
    if (!started || finished) return;
    const id = setInterval(() => setSeconds((s) => {
      if (s <= 1) { setFinished(true); return 0; }
      return s - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [started, finished]);

  const reset = () => {
    setStarted(false); setIndex(0); setScore(0); setAnswered(0);
    setSeconds(600); setFinished(false);
  };
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <Screen title="Mock test" subtitle={`10 questions · 10 minutes · Class ${profile.classLevel}`}
      onBack={nav.pop} onRefresh={!started ? data.refresh : undefined} refreshing={data.refreshing}>
      <View style={{ maxWidth: layout.desktop ? 760 : undefined, alignSelf: 'center', width: '100%' }}>
        {!started && (
          <>
            <View style={[styles.wrapRow, { marginBottom: 16 }]}>
              <Chip label="Mixed subjects" active={!subject} onPress={() => setSubject(undefined)} />
              {mockSubjects.map((s) => (
                <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
              ))}
            </View>
            {data.loading && <Skeleton height={140} />}
            {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
            {!data.loading && !data.error && items.length === 0 && (
              <EmptyState title="Not enough questions yet"
                body="This pick does not have a full mock set right now. Try mixed subjects."
                actionLabel={subject ? 'Try mixed subjects' : 'Try again'}
                onAction={() => (subject ? setSubject(undefined) : data.retry())} />
            )}
            {items.length > 0 && (
              <Glass strong style={{ padding: 22, gap: 10 }}>
                <Timer size={30} color={t.coral} />
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>
                  {items.length} questions, one sitting
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
                  Answer each question, then move on. Your result appears at the end, or when
                  time runs out. Every answer counts toward Progress.
                </Text>
                <PrimaryButton label="Start mock test" onPress={() => setStarted(true)} />
              </Glass>
            )}
          </>
        )}
        {started && !finished && items[index] && (
          <>
            <View style={styles.mockMeta}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted }}>
                Question {index + 1} of {items.length}
              </Text>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: seconds < 60 ? t.coral : t.ink }}>
                {mm}:{ss}
              </Text>
            </View>
            <AnimatedBar progress={answered / items.length} color={t.coral} />
            <View style={{ height: 14 }} />
            <QuestionCard key={items[index].id} q={items[index]}
              onAnswered={(ok) => {
                setAnswered((a) => a + 1);
                if (ok) setScore((s) => s + 1);
                void recordAttempt({
                  subject: items[index].subject, chapter: items[index].chapter,
                  correct: ok, source: 'mock',
                });
              }} />
            <View style={{ height: 14 }} />
            <PrimaryButton
              label={index + 1 === items.length ? 'Finish and see result' : 'Next question'}
              onPress={() => (index + 1 === items.length ? setFinished(true) : setIndex(index + 1))} />
          </>
        )}
        {finished && (
          <Glass strong style={{ padding: 26, alignItems: 'center', gap: 12 }}>
            <ProgressRing progress={items.length ? score / items.length : 0} size={124}>
              <View style={{ alignItems: 'center' }}>
                <Trophy size={24} color={t.mint} />
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 24, color: t.ink }}>
                  {score} / {items.length}
                </Text>
              </View>
            </ProgressRing>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.muted, textAlign: 'center', lineHeight: 22 }}>
              {score === items.length ? 'Perfect score. Board-ready.'
                : score >= items.length * 0.7 ? 'Strong work. Review the misses in Practice.'
                : 'Good attempt. Practice the weak chapters and try again.'}
            </Text>
            <View style={{ alignSelf: 'stretch', gap: 10 }}>
              <PrimaryButton label="Take another mock" onPress={reset} />
              <PrimaryButton label="See my progress" onPress={() => nav.push({ name: 'progress' })} />
            </View>
          </Glass>
        )}
      </View>
    </Screen>
  );
}

/* ---------------- Games ---------------- */
function SpeedMaths({ onExit }: { onExit: () => void }) {
  const { t } = useStore();
  const { best, record } = useBest('games:speed-maths:best', (c, cur) => c > cur);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(60);
  const [score, setScore] = useState(0);
  const [answer, setAnswer] = useState('');
  const [problem, setProblem] = useState<{ text: string; value: number }>({ text: '', value: 0 });
  const [feedback, setFeedback] = useState('');
  const next = () => {
    const kind = Math.floor(Math.random() * 3);
    const a = 3 + Math.floor(Math.random() * 40);
    const b = 3 + Math.floor(Math.random() * 30);
    if (kind === 0) setProblem({ text: `${a} + ${b}`, value: a + b });
    else if (kind === 1) setProblem({ text: `${a + b} − ${b}`, value: a });
    else { const x = 2 + Math.floor(Math.random() * 11); const y = 2 + Math.floor(Math.random() * 11); setProblem({ text: `${x} × ${y}`, value: x * y }); }
    setAnswer('');
  };
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setTime((s) => {
      if (s <= 1) { setPlaying(false); return 0; }
      return s - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [playing]);
  useEffect(() => { if (!playing && time === 0 && score > 0) record(score); }, [playing, time, score, record]);
  const start = () => { setScore(0); setTime(60); setFeedback(''); next(); setPlaying(true); };
  const submit = () => {
    if (Number(answer) === problem.value) { setScore((s) => s + 1); setFeedback('Correct'); }
    else setFeedback(`That was ${problem.value}`);
    next();
  };
  return (
    <Glass strong style={{ padding: 22, gap: 12 }}>
      <GameHeader title="Speed Maths" subtitle="60 seconds · addition, subtraction, multiplication"
        icon={Calculator} onExit={onExit}
        best={best !== null ? `Best ${best}` : undefined} />
      {!playing ? (
        <>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
            {time === 0 ? `Time up. You solved ${score} correctly.` : 'How many sums can you crack in a minute?'}
          </Text>
          <PrimaryButton label={time === 0 ? 'Play again' : 'Start'} onPress={start} />
        </>
      ) : (
        <>
          <View style={styles.mockMeta}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted }}>Score {score}</Text>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: time < 10 ? t.coral : t.ink }}>{time}s</Text>
          </View>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 40, color: t.ink, textAlign: 'center' }}>{problem.text}</Text>
          <Field label="Your answer" value={answer} onChangeText={setAnswer}
            keyboardType="number-pad" returnKeyType="done" onSubmitEditing={submit} placeholder="Type the answer" />
          {feedback ? <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: t.muted }}>{feedback}</Text> : null}
          <PrimaryButton label="Answer" onPress={submit} />
        </>
      )}
    </Glass>
  );
}

function WordBuilder({ onExit }: { onExit: () => void }) {
  const { t } = useStore();
  const { best, record } = useBest('games:word-builder:best', (c, cur) => c > cur);
  const words = useFetch(() => api.words(), []);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const item = words.data?.[index % Math.max(words.data.length, 1)];
  return (
    <Glass strong style={{ padding: 22, gap: 12 }}>
      <GameHeader title="Word Builder" subtitle="Pick the word that matches the meaning"
        icon={SpellCheck} onExit={onExit}
        best={best !== null ? `Best streak score ${best}` : undefined} />
      {words.loading && <Skeleton height={120} />}
      {words.error && <ErrorState message={words.error} onRetry={words.retry} />}
      {item && (
        <>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>Score {score}</Text>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 17, color: t.ink, lineHeight: 25 }}>
            Which word means: “{item.meaning}”?
          </Text>
          <View style={styles.wrapRow}>
            {item.options.map((opt) => (
              <Chip key={opt} label={opt}
                active={picked !== null && opt === item.word}
                onPress={() => {
                  if (picked) return;
                  setPicked(opt);
                  if (opt === item.word) { setScore((s) => s + 1); record(score + 1); }
                }} />
            ))}
          </View>
          {picked && (
            <>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: picked === item.word ? t.success : t.coral }}>
                {picked === item.word ? `Yes — ${item.word}.` : `The word is ${item.word}.`}
              </Text>
              <PrimaryButton label="Next word" onPress={() => { setPicked(null); setIndex((i) => i + 1); }} />
            </>
          )}
        </>
      )}
    </Glass>
  );
}

function GameHeader({ title, subtitle, icon: Icon, onExit, best }: {
  title: string; subtitle: string; icon: LucideIcon; onExit: () => void; best?: string;
}) {
  const { t } = useStore();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Press onPress={onExit} label="Back to games">
        <Glass style={styles.gameBackBtn}><ChevronLeft size={22} color={t.ink} /></Glass>
      </Press>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>{title}</Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>{subtitle}</Text>
      </View>
      <Icon size={26} color={t.mint} />
      {best ? (
        <View style={[styles.bestChip, { backgroundColor: t.chip, borderColor: t.border }]}>
          <Trophy size={13} color={t.coral} />
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: t.ink }}>{best}</Text>
        </View>
      ) : null}
    </View>
  );
}

type GameId = 'sudoku' | 'chess' | '2048' | 'quiz-battle' | 'speed-maths' | 'word-builder';

/** Best-score labels read fresh each time the catalog mounts (the
 *  parent remounts it after a game via `key`), from the same
 *  AsyncStorage keys the games themselves write. */
function useBestLabels(): Partial<Record<GameId, string>> {
  const [labels, setLabels] = useState<Partial<Record<GameId, string>>>({});
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const keys = [
          'games:sudoku:best:easy', 'games:sudoku:best:medium', 'games:sudoku:best:hard',
          'games:chess:record', 'games:2048:best', 'games:quiz:best',
          'games:speed-maths:best', 'games:word-builder:best',
        ];
        const pairs = await AsyncStorage.multiGet(keys);
        const get = (k: string) => pairs.find(([key]) => key === k)?.[1] ?? null;
        const out: Partial<Record<GameId, string>> = {};
        const sudoku = (['easy', 'medium', 'hard'] as const)
          .map((d) => { const v = get(`games:sudoku:best:${d}`); return v ? `${d} ${formatClock(Number(v))}` : null; })
          .filter(Boolean);
        if (sudoku.length) out.sudoku = `Best · ${sudoku.join(' · ')}`;
        const chessRaw = get('games:chess:record');
        if (chessRaw) {
          const r = JSON.parse(chessRaw) as { wins?: number; draws?: number; losses?: number };
          if ((r.wins ?? 0) + (r.draws ?? 0) + (r.losses ?? 0) > 0) {
            out.chess = `Record · ${r.wins ?? 0}W ${r.draws ?? 0}D ${r.losses ?? 0}L`;
          }
        }
        const num = (k: string) => { const v = get(k); return v ? Number(v) : null; };
        if (num('games:2048:best')) out['2048'] = `Best score · ${num('games:2048:best')?.toLocaleString('en-IN')}`;
        if (num('games:quiz:best')) out['quiz-battle'] = `Best score · ${num('games:quiz:best')?.toLocaleString('en-IN')}`;
        if (num('games:speed-maths:best')) out['speed-maths'] = `Best · ${num('games:speed-maths:best')} in 60s`;
        if (num('games:word-builder:best')) out['word-builder'] = `Best score · ${num('games:word-builder:best')}`;
        if (live) setLabels(out);
      } catch { /* best labels are decoration; catalog still works */ }
    })();
    return () => { live = false; };
  }, []);
  return labels;
}

function GamesCatalog({ onPlay }: { onPlay: (id: GameId) => void }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const best = useBestLabels();
  const entries: { id: GameId; title: string; tagline: string; icon: LucideIcon }[] = [
    ...GAME_CATALOG.map((g) => ({ id: g.id as GameId, title: g.title, tagline: g.tagline, icon: g.icon })),
    { id: 'speed-maths', title: 'Speed Maths', icon: Calculator,
      tagline: '60-second arithmetic sprint · beat your best' },
    { id: 'word-builder', title: 'Word Builder', icon: SpellCheck,
      tagline: 'Vocabulary meanings · build your word power' },
  ];
  return (
    <>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21, marginBottom: 16 }}>
        Six proper games. Quiz Battle pulls real Class {profile.classLevel} questions
        from the question bank; the rest run fully on your device.
      </Text>
      <View style={styles.tileGrid}>
        {entries.map((g, i) => (
          <Rise key={g.id} index={i}
            style={{ width: layout.mobile ? '100%' : colWidth(layout.desktop ? 3 : 2) }}>
            <Press onPress={() => onPlay(g.id)} label={`Play ${g.title}`} shine tilt>
              <Glass strong style={styles.gameCard}>
                <View style={[styles.gameIcon, { backgroundColor: t.chip, borderColor: t.border }]}>
                  <g.icon size={28} color={i % 3 === 1 ? t.coral : i % 3 === 2 ? t.ice : t.mint} />
                </View>
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>{g.title}</Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19, flex: 1 }}>
                  {g.tagline}
                </Text>
                <View style={styles.gameCardFoot}>
                  {best[g.id] ? (
                    <View style={[styles.bestChip, { backgroundColor: t.chip, borderColor: t.border }]}>
                      <Trophy size={13} color={t.coral} />
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: t.ink }}>{best[g.id]}</Text>
                    </View>
                  ) : (
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.faint }}>Not played yet</Text>
                  )}
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.mint }}>Play</Text>
                    <ChevronRight size={16} color={t.mint} />
                  </View>
                </View>
              </Glass>
            </Press>
          </Rise>
        ))}
      </View>
    </>
  );
}

export function GamesScreen({ nav }: { nav: Nav }) {
  const { profile } = useStore();
  const [game, setGame] = useState<GameId | null>(null);
  const [visits, setVisits] = useState(0);
  const exit = () => { setGame(null); setVisits((v) => v + 1); };
  if (game === null) {
    return (
      <Screen title="Games" subtitle="Proper games, still teaching." onBack={nav.pop}>
        <GamesCatalog key={visits} onPlay={setGame} />
      </Screen>
    );
  }
  const entry = GAME_CATALOG.find((g) => g.id === game);
  return (
    <Screen>
      {entry ? (
        <entry.component
          onExit={exit}
          fetchQuestions={game === 'quiz-battle'
            ? () => api.questions({ class: profile.classLevel, per: 50 })
                .then((r) => r.items.filter((q) => q.options_en?.length >= 2))
            : undefined}
        />
      ) : game === 'speed-maths' ? (
        <SpeedMaths onExit={exit} />
      ) : (
        <WordBuilder onExit={exit} />
      )}
    </Screen>
  );
}

/* ---------------- Tutor (honest demo) ---------------- */
export function TutorScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const topics = useFetch(() => api.tutorTopics(), []);
  const [question, setQuestion] = useState('');
  const [steps, setSteps] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const ask = async (q: string) => {
    if (!q.trim()) return;
    setLoading(true); setError('');
    try {
      try {
        const r = await api.aiTutor(q, profile.classLevel);
        setSteps([r.answer]); setTitle('AI tutor answer');
      } catch (aiErr) {
        const r = await api.tutor(q);
        if (r.steps?.length) { setSteps(r.steps); setTitle(r.title ?? 'Prepared notes'); }
        else throw aiErr;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'AI Tutor is unavailable right now.');
    } finally { setLoading(false); }
  };
  return (
    <Screen title="Tutor" subtitle="Ask any CBSE question, step-by-step AI help." onBack={nav.pop}>
      <View style={{ maxWidth: layout.desktop ? 820 : undefined, alignSelf: 'center', width: '100%' }}>
        <Glass style={{ padding: 16, marginBottom: 16 }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.coral }}>AI tutor (not Abhishek Sir)</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21, marginTop: 4 }}>
            {topics.data?.note ?? 'AI tutor answers are AI-generated, not from Abhishek Sir. If AI is not set up on the server, prepared topic notes are used instead.'}
          </Text>
        </Glass>
        <View style={[styles.wrapRow, { marginBottom: 16 }]}>
          {(topics.data?.topics ?? ['Fractions', 'Photosynthesis', 'English tenses', 'Percentages']).map((topic) => (
            <Chip key={topic} label={topic} onPress={() => { setQuestion(topic); ask(topic); }} />
          ))}
        </View>
        <Field label="Ask about a topic" value={question} onChangeText={setQuestion}
          placeholder="e.g. How do I add fractions?" returnKeyType="search"
          onSubmitEditing={() => ask(question)} />
        <PrimaryButton label="Ask AI tutor" loading={loading} onPress={() => ask(question)} />
        {error ? <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.danger, marginTop: 12 }}>{error}</Text> : null}
        {steps.length > 0 && (
          <Glass strong style={{ padding: 20, marginTop: 16, gap: 12 }}>
            {title ? <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: t.ink }}>{title}</Text> : null}
            {steps.map((step, i) => (
              <Rise key={i} index={i}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={[styles.stepNum, { backgroundColor: t.mint }]}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.onAccent }}>{i + 1}</Text>
                  </View>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.ink, lineHeight: 22, flex: 1 }}>{step}</Text>
                </View>
              </Rise>
            ))}
          </Glass>
        )}
      </View>
    </Screen>
  );
}

/* ---------------- Settings ---------------- */
function ToggleRow({ label, body, value, onChange }: {
  label: string; body: string; value: boolean; onChange: (v: boolean) => void;
}) {
  const { t } = useStore();
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: FONT_MED, fontSize: 15, color: t.ink }}>{label}</Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>{body}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label}
        trackColor={{ true: t.mint, false: t.border }} thumbColor="#FFFFFF" />
    </View>
  );
}

export function SettingsScreen({ nav }: { nav: Nav }) {
  const { t, profile, setProfile, settings, setSettings, user, setUser, setSession, setOnboarded } = useStore();
  const { checkForUpdates } = useSite();
  const [updateMsg, setUpdateMsg] = useState('');
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const onCheckForUpdates = async () => {
    setCheckingUpdate(true); setUpdateMsg('');
    try {
      setUpdateMsg(await checkForUpdates(true));
    } catch {
      setUpdateMsg('Could not check for updates right now. Try again shortly.');
    } finally { setCheckingUpdate(false); }
  };
  const layout = useLayout();
  const [name, setName] = useState(profile.name);
  const [saved, setSaved] = useState('');
  const saveProfile = async () => {
    setProfile({ name: name.trim() });
    if (user) {
      try {
        const r = await api.updateMe({
          name: name.trim(), classLevel: profile.classLevel, goal: profile.goal,
          preferences: { ...settings },
        });
        setUser(r.user);
        setSaved('Saved to your account.');
      } catch (e) {
        setSaved(e instanceof Error ? `Saved on this device. Account sync failed: ${e.message}` : 'Saved on this device.');
      }
    } else {
      setSaved('Saved on this device.');
    }
  };
  const profileCard = (
    <>
      <SectionTitle>Profile</SectionTitle>
      <Glass style={{ padding: 20 }}>
        <Field label="Your name" value={name} onChangeText={setName} placeholder="Your name" autoCapitalize="words" />
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 8 }}>Class</Text>
        <View style={[styles.wrapRow, { marginBottom: 16 }]}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
            <Chip key={c} label={`${c}`} active={profile.classLevel === c}
              onPress={() => setProfile({ classLevel: c })} />
          ))}
        </View>
        <PrimaryButton label="Save profile" onPress={saveProfile} />
        {saved ? <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginTop: 10 }}>{saved}</Text> : null}
      </Glass>
    </>
  );
  const appearanceCard = (
    <>
      <SectionTitle>Appearance</SectionTitle>
      <Glass style={{ padding: 20 }}>
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 8 }}>Theme</Text>
        <View style={styles.wrapRow}>
          {(['dark', 'light', 'system'] as ThemeMode[]).map((m) => (
            <Chip key={m} label={m[0].toUpperCase() + m.slice(1)} active={settings.theme === m}
              onPress={() => setSettings({ theme: m })} />
          ))}
        </View>
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginTop: 18, marginBottom: 8 }}>
          Animation
        </Text>
        <View style={styles.wrapRow}>
          {([['full', 'Full'], ['gentle', 'Gentle'], ['off', 'Off']] as [MotionMode, string][]).map(([m, label]) => (
            <Chip key={m} label={label} active={settings.motion === m}
              onPress={() => setSettings({ motion: m })} />
          ))}
        </View>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginTop: 10, lineHeight: 19 }}>
          Full brings drifting glass light, springs, tilt and shine. Gentle keeps soft fades.
          Off stops motion completely. Your device reduced-motion setting is always respected too.
        </Text>
      </Glass>
    </>
  );
  const rest = (
    <>
      <SectionTitle>Notifications</SectionTitle>
      <Glass style={{ paddingHorizontal: 20, paddingVertical: 6 }}>
        <ToggleRow label="Study reminders" body="A nudge to keep your daily streak."
          value={settings.notifyStudy} onChange={(v) => setSettings({ notifyStudy: v })} />
        <ToggleRow label="New sample papers" body="When fresh papers land for your class."
          value={settings.notifyPapers} onChange={(v) => setSettings({ notifyPapers: v })} />
        <ToggleRow label="Game challenges" body="Occasional Speed Maths challenges."
          value={settings.notifyGames} onChange={(v) => setSettings({ notifyGames: v })} />
        <LeaderboardOptInRow />
      </Glass>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginTop: 10 }}>
        Preferences are saved now; push delivery switches on when notifications are connected.
      </Text>

      <SectionTitle>Accessibility & privacy</SectionTitle>
      <Glass style={{ padding: 20, gap: 12 }}>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
          Font size, dyslexia-friendly text, high contrast, app-lock PIN and
          exporting your data.
        </Text>
        <PrimaryButton label="Accessibility, PIN lock & data export"
          onPress={() => nav.push({ name: 'accessibility' })} />
        <PrimaryButton label="Help & FAQ" onPress={() => nav.push({ name: 'help' })} />
      </Glass>

      <SectionTitle>Account</SectionTitle>
      <Glass style={{ padding: 20, gap: 12 }}>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
          {user
            ? `Signed in as ${user.email}${user.role ? ` · ${user.role}` : ''}. One account for the website and the app.`
            : 'You need an account to use The Success Squad.'}
        </Text>
        <PrimaryButton label={user ? 'Manage account' : 'Log in or sign up'}
          onPress={() => nav.push({ name: 'auth' })} />
        {isStaff(user) && (
          <PrimaryButton label="Open Admin panel" onPress={() => nav.push({ name: 'admin' })} />
        )}
        {user && (
          <PrimaryButton coral label="Log out" onPress={async () => {
            try { await api.logout(); } catch { /* local logout still applies */ }
            setSession(null, null);
          }} />
        )}
        <Press onPress={() => setOnboarded(false)} label="Replay onboarding">
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted, textAlign: 'center', paddingVertical: 10 }}>
            Replay onboarding
          </Text>
        </Press>
      </Glass>

      <SectionTitle>App</SectionTitle>
      <Glass style={{ padding: 20, gap: 12 }}>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
          App version v{APP_VERSION}
        </Text>
        <PrimaryButton label="Check for updates" loading={checkingUpdate}
          onPress={onCheckForUpdates} />
        {updateMsg ? (
          <Text accessibilityLiveRegion="polite"
            style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            {updateMsg}
          </Text>
        ) : null}
      </Glass>
    </>
  );
  return (
    <Screen title="Settings" onBack={nav.pop}>
      {layout.desktop ? (
        <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>{profileCard}{appearanceCard}</View>
          <View style={{ flex: 1 }}>{rest}</View>
        </View>
      ) : (
        <>{profileCard}{appearanceCard}{rest}</>
      )}
    </Screen>
  );
}

/* ---------------- More tab: every feature, one grid ---------------- */
export function MoreScreen({ nav }: { nav: Nav }) {
  const { t, user, profile } = useStore();
  const { config } = useSite();
  const layout = useLayout();
  // 5th element: owner feature flag (site-config); row hides when off.
  const allRows: [string, string, LucideIcon, () => void, SiteFeatureKey?][] = [
    ['More tools', 'Planner, focus, formulas, quizzes, badges & more', Sparkles, () => nav.push({ name: 'tools' }), 'tools'],
    ['Videos', 'Lessons from the YouTube channel, in-app', Video, () => nav.push({ name: 'videos' }), 'videos'],
    ['Live classes', 'Join live, see upcoming classes', Radio, () => nav.push({ name: 'live' }), 'live'],
    ['Community', 'Ask doubts, help the squad', Users, () => nav.push({ name: 'community' }), 'community'],
    ['Notifications', 'Announcements and class updates', Bell, () => nav.push({ name: 'notifications' })],
    ['Assignments', 'Homework to tick off', ClipboardList, () => nav.push({ name: 'assignments' })],
    ['Timetable', 'Your class schedule', CalendarClock, () => nav.push({ name: 'timetable' })],
    ['Leaderboard', 'Squad XP rankings', Trophy, () => nav.push({ name: 'leaderboard' })],
    ...(isStaff(user)
      ? [['Admin panel', 'Channel, users, live, moderation', ShieldCheck,
          () => nav.push({ name: 'admin' })] as [string, string, LucideIcon, () => void, SiteFeatureKey?]]
      : []),
    ['Search', 'Books, papers, questions, chapters', Search, () => nav.push({ name: 'search' })],
    ['Daily challenge', 'Five questions, fresh every day', CalendarDays, () => nav.push({ name: 'daily' })],
    ['Flashcards', 'Flip, judge, remember', Layers, () => nav.push({ name: 'flashcards' })],
    ['Progress', 'Accuracy, streak and subject bars', TrendingUp, () => nav.push({ name: 'progress' })],
    ['My library', 'Bookmarks, recent reading, downloads', Library, () => nav.push({ name: 'library' })],
    ['Bookmarks', 'Saved books, papers and pages', Bookmark, () => nav.push({ name: 'library' })],
    ['Notes', 'Your words, chapter by chapter', NotebookPen, () => nav.push({ name: 'notes' })],
    ['Downloads', 'Files saved from the reader', Download, () => nav.push({ name: 'downloads' })],
    ['Sample papers', 'Board-style papers, read in-app', FileText, () => nav.push({ name: 'papers' }), 'papers'],
    ['Previous-year papers', 'Official CBSE papers, timed attempts, marking schemes', Timer, () => nav.push({ name: 'paperMode' }), 'papers'],
    ['Revision', 'Weak topics from your attempts, targeted practice', Crosshair, () => nav.push({ name: 'revision' })],
    ['Exam countdown', 'Exam date, days left, syllabus checklist', CalendarClock, () => nav.push({ name: 'examPlan' })],
    ['Mock test', '10 questions against the clock', Timer, () => nav.push({ name: 'mock' })],
    ['Games', 'Chess, Sudoku, 2048, Quiz Battle and more', Gamepad2, () => nav.push({ name: 'games' }), 'games'],
    ['AI Tutor', 'Prepared step-by-step help', Brain, () => nav.push({ name: 'tutor' })],
    [user ? 'Your account' : 'Log in or sign up',
      user ? user.email : 'One account for website + app', user ? UserRound : LogIn,
      () => nav.push({ name: 'auth' })],
    ['Settings', 'Profile, theme, animation, notifications', SettingsIcon, () => nav.push({ name: 'settings' })],
  ];
  const rows = allRows.filter(([, , , , feature]) => !feature || config.features[feature]);
  return (
    <Screen title="More" subtitle={`Class ${profile.classLevel} · ${profile.goal}`}>
      <InstallButton />
      <View style={styles.tileGrid}>
        {rows.map(([label, body, Icon, go], i) => (
          <Rise key={label} index={i % 10}
            style={{ width: layout.mobile ? '100%' : colWidth(layout.desktop ? 3 : 2) }}>
            <Press onPress={go} label={label} shine tilt>
              <Glass style={styles.moreRow}>
                <Icon size={26} color={t.mint} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 16, color: t.ink }}>{label}</Text>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>{body}</Text>
                </View>
              </Glass>
            </Press>
          </Rise>
        ))}
      </View>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint, marginTop: 18, lineHeight: 19 }}>
        The Success Squad with Abhishek Sir · Free CBSE learning for Classes 1 to 10, in English.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  mockMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  stepNum: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, minHeight: 56 },
  gameCard: { padding: 20, gap: 10, marginBottom: 12, minHeight: 196, height: '100%' },
  gameIcon: {
    width: 56, height: 56, borderRadius: 19, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  gameCardFoot: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10,
  },
  bestChip: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10,
    paddingVertical: 5, borderRadius: 999, borderWidth: 1,
  },
  gameBackBtn: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  moreRow: {
    flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18,
    marginBottom: 12, minHeight: 84, height: '100%',
  },
});
