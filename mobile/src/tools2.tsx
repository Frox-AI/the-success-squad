import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Text } from './text';
import {
  Award, Check, Copy, Download, Flame, Lock, ShieldCheck, Snowflake, Trophy, X,
} from 'lucide-react-native';
import { api, isStaff, type ElementInfo } from './api';
import { useStore } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_DISPLAY_X,
  FONT_MED, FONT_SEMI, Glass, Press, PrimaryButton, QuestionCard, Rise, Screen,
  SectionTitle, Skeleton, useFetch, useLayout, useSubjects,
} from './components';
import { AnimatedBar, FlipCard, ProgressRing, colWidth } from './motion';
import {
  Notice, SmallButton, StatPill, copyOrShare, downloadOrShareJson, errText,
  hashPin, toolStyles,
} from './toolkit';
import { fmtDay, fmtWhen } from './social';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  OFFLINE_KEY, formatBytes, makeSavedPack, normaliseBundle, packStudyCounts,
  packSummary, parseSavedPacks, removeSavedPack, searchPackNotes,
  studyFlashcards, studyFormulas, studyNotes, studyQuestions,
  totalSavedBytes, upsertSavedPack,
  type PackFlashcard, type SavedPack,
} from './offline';
import type { Nav } from './nav';

/* ---------------- Periodic table ---------------- */
const CATEGORY_COLORS = ['#2EE6B0', '#FF7A6B', '#8CD8FF', '#7BE0C3', '#FFB59E', '#A8C8FF'];
export function PeriodicScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const layout = useLayout();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<ElementInfo | null>(null);
  const data = useFetch(() => api.elements(), []);
  const categories = useMemo(
    () => [...new Set((data.data ?? []).map((e) => e.category).filter(Boolean))] as string[],
    [data.data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data.data ?? []).filter((e) =>
      (!category || e.category === category)
      && (!q || e.name.toLowerCase().includes(q) || e.symbol.toLowerCase() === q
        || String(e.atomicNumber) === q));
  }, [data.data, query, category]);
  const colorFor = (e: ElementInfo) => {
    const idx = categories.indexOf(e.category ?? '');
    return CATEGORY_COLORS[Math.max(0, idx) % CATEGORY_COLORS.length];
  };
  const cols = layout.desktop ? 9 : layout.tablet ? 6 : 4;
  return (
    <Screen title="Periodic table" subtitle="Tap any element for its detail card."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <Field label="Search elements" value={query} onChangeText={setQuery}
        placeholder="Name, symbol or atomic number…" autoCapitalize="none" returnKeyType="search" />
      {categories.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
          <Chip label="All categories" active={!category} onPress={() => setCategory(undefined)} />
          {categories.map((c) => (
            <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
          ))}
        </ScrollView>
      )}
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && shown.length === 0 && (
        <EmptyState title="No elements match" body="Try another search or category." />
      )}
      <View style={toolStyles.tileGrid}>
        {shown.map((e) => (
          <View key={e.atomicNumber} style={{ width: colWidth(cols) }}>
            <Press onPress={() => setSelected(e)} label={`${e.name}, element ${e.atomicNumber}`} shine>
              <Glass style={[styles.elementCell, { borderColor: colorFor(e) }]}>
                <Text style={{ fontFamily: FONT_MED, fontSize: 11, color: t.muted }}>
                  {e.atomicNumber}
                </Text>
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: colorFor(e) }}>
                  {e.symbol}
                </Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT_BODY, fontSize: 11, color: t.ink }}>
                  {e.name}
                </Text>
                {e.atomicMass !== undefined && (
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 10, color: t.faint }}>
                    {e.atomicMass}
                  </Text>
                )}
              </Glass>
            </Press>
          </View>
        ))}
      </View>

      <Modal visible={!!selected} transparent animationType="fade"
        onRequestClose={() => setSelected(null)}>
        <View style={styles.modalWrap}>
          <Glass strong style={styles.modalCard}>
            {selected && (
              <>
                <View style={toolStyles.rowCenter}>
                  <View style={[styles.elementBig, { borderColor: colorFor(selected), backgroundColor: t.chip }]}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted }}>
                      {selected.atomicNumber}
                    </Text>
                    <Text style={{ fontFamily: FONT_DISPLAY_X, fontSize: 36, color: colorFor(selected) }}>
                      {selected.symbol}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 24, color: t.ink }}>
                      {selected.name}
                    </Text>
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
                      {[
                        selected.category,
                        selected.atomicMass !== undefined ? `Mass ${selected.atomicMass}` : null,
                        selected.group ? `Group ${selected.group}` : null,
                        selected.period ? `Period ${selected.period}` : null,
                      ].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                  <Press onPress={() => setSelected(null)} label="Close element detail">
                    <View style={[styles.iconBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
                      <X size={19} color={t.ink} />
                    </View>
                  </Press>
                </View>
                {selected.electronConfiguration ? (
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 20 }}>
                    Electron configuration: {selected.electronConfiguration}
                  </Text>
                ) : null}
                {selected.summary ? (
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
                    {selected.summary}
                  </Text>
                ) : null}
                <PrimaryButton label="Close" onPress={() => setSelected(null)} />
              </>
            )}
          </Glass>
        </View>
      </Modal>
    </Screen>
  );
}

/* ---------------- Geography quiz ---------------- */
export function GeoQuizScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [verdict, setVerdict] = useState('');
  const [finished, setFinished] = useState(false);
  const data = useFetch(() => api.geoQuiz(), []);
  const questions = data.data ?? [];
  const q = questions[index];
  const pick = async (option: string) => {
    if (!q || picked) return;
    setPicked(option);
    try {
      const r = await api.geoCheck(q.id, option);
      if (r.correct) setScore((s) => s + 1);
      setVerdict(r.correct
        ? `Correct!${r.explanation ? ` ${r.explanation}` : ''}`
        : `Not quite.${r.correctAnswer ? ` Answer: ${r.correctAnswer}.` : ''}${r.explanation ? ` ${r.explanation}` : ''}`);
    } catch (e) {
      setVerdict(errText(e, 'Answer check failed — try the next one.'));
    }
  };
  const next = () => {
    setPicked(null); setVerdict('');
    if (index + 1 >= questions.length) setFinished(true);
    else setIndex(index + 1);
  };
  const restart = () => {
    setIndex(0); setScore(0); setPicked(null); setVerdict(''); setFinished(false);
    data.refresh();
  };
  return (
    <Screen title="Geography quiz" subtitle="Capitals, rivers, mountains and more."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {data.loading && <Skeleton height={180} />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && questions.length === 0 && (
        <EmptyState title="No quiz ready yet" body="Geography questions will appear here soon." />
      )}
      {!finished && q && (
        <Glass strong style={{ padding: 22, gap: 14 }}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
            Question {index + 1} of {questions.length} · Score {score}
          </Text>
          <AnimatedBar progress={index / Math.max(questions.length, 1)} color={t.ice} />
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink, lineHeight: 27 }}>
            {q.question}
          </Text>
          <View style={{ gap: 10 }}>
            {q.options.map((option) => (
              <Press key={option} onPress={() => pick(option)} label={option} disabled={!!picked}>
                <View style={[styles.optionRow, {
                  backgroundColor: picked === option ? t.chip : 'transparent',
                  borderColor: picked === option ? t.ice : t.border,
                }]}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 15, color: t.ink, flex: 1 }}>
                    {option}
                  </Text>
                  {picked === option && <Check size={18} color={t.ice} />}
                </View>
              </Press>
            ))}
          </View>
          {verdict ? (
            <>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
                {verdict}
              </Text>
              <PrimaryButton label={index + 1 >= questions.length ? 'See result' : 'Next question'}
                onPress={next} />
            </>
          ) : null}
        </Glass>
      )}
      {finished && (
        <Glass strong style={{ padding: 26, alignItems: 'center', gap: 12 }}>
          <ProgressRing progress={questions.length ? score / questions.length : 0} size={124}>
            <View style={{ alignItems: 'center' }}>
              <Trophy size={24} color={t.mint} />
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 24, color: t.ink }}>
                {score} / {questions.length}
              </Text>
            </View>
          </ProgressRing>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.muted, textAlign: 'center' }}>
            {score === questions.length ? 'Perfect — atlas-level knowledge.'
              : score >= questions.length * 0.7 ? 'Strong geography. Keep exploring.'
                : 'Good try — the map rewards practice.'}
          </Text>
          <View style={{ alignSelf: 'stretch' }}>
            <PrimaryButton label="Play again" onPress={restart} />
          </View>
        </Glass>
      )}
    </Screen>
  );
}

/* ---------------- Typing test (local) ---------------- */
const PASSAGES = [
  'The quick brown fox jumps over the lazy dog near the river bank while the morning sun rises over the quiet hills.',
  'Learning a little every day builds strong habits, sharp memory and confidence that grows with every small victory.',
  'India is a land of many rivers, mountains, languages and festivals, united by curiosity, kindness and hard work.',
  'Photosynthesis is the process by which green plants make their own food using sunlight, water and carbon dioxide.',
];
export function TypingScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const [passageIdx, setPassageIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(60);
  const [done, setDone] = useState(false);
  const passage = PASSAGES[passageIdx % PASSAGES.length];

  useEffect(() => {
    if (!startedAt || done) return;
    const id = setInterval(() => {
      const left = 60 - Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(Math.max(0, left));
      if (left <= 0) setDone(true);
    }, 250);
    return () => clearInterval(id);
  }, [startedAt, done]);
  useEffect(() => { if (typed.length >= passage.length && startedAt) setDone(true); },
    [typed, passage, startedAt]);

  const correctChars = typed.split('').filter((c, i) => c === passage[i]).length;
  const elapsedMin = startedAt ? Math.max((Date.now() - startedAt) / 60000, 1 / 60) : 0;
  const wpm = done && elapsedMin ? Math.round((correctChars / 5) / Math.min(elapsedMin, 1)) : 0;
  const accuracy = typed.length ? Math.round((correctChars / typed.length) * 100) : 100;
  const reset = (nextPassage = false) => {
    if (nextPassage) setPassageIdx((i) => i + 1);
    setTyped(''); setStartedAt(null); setSeconds(60); setDone(false);
  };
  return (
    <Screen title="Typing test" subtitle="60 seconds. Type the passage exactly."
      onBack={nav.pop}>
      <Glass strong style={{ padding: 22, gap: 14 }}>
        <View style={[toolStyles.rowCenter, { justifyContent: 'space-between' }]}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted }}>
            {startedAt ? `${seconds}s left` : 'Start typing to begin'}
          </Text>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ice }}>
            Accuracy {accuracy}%
          </Text>
        </View>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 18, lineHeight: 28 }}>
          {passage.split('').map((c, i) => (
            <Text key={i} style={{
              color: i < typed.length
                ? (typed[i] === c ? t.mint : t.coral)
                : i === typed.length ? t.ink : t.faint,
              textDecorationLine: i === typed.length ? 'underline' : 'none',
            }}>
              {c}
            </Text>
          ))}
        </Text>
        <Field label="Type here" value={typed}
          onChangeText={(v) => {
            if (done) return;
            if (!startedAt && v.length) setStartedAt(Date.now());
            setTyped(v.slice(0, passage.length));
          }}
          placeholder="Start typing…" autoCapitalize="none" autoCorrect={false} multiline />
        {done && (
          <View style={{ alignItems: 'center', gap: 6 }}>
            <Text style={{ fontFamily: FONT_DISPLAY_X, fontSize: 40, color: t.mint }}>
              {wpm} WPM
            </Text>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
              {accuracy}% accuracy · {correctChars} correct characters
            </Text>
          </View>
        )}
        <View style={toolStyles.rowCenter}>
          <SmallButton label="Restart" onPress={() => reset()} />
          <SmallButton label="New passage" onPress={() => reset(true)} coral />
        </View>
      </Glass>
    </Screen>
  );
}

/* ---------------- Certificates ---------------- */
export function CertificatesScreen({ nav }: { nav: Nav }) {
  const { t, user, profile } = useStore();
  const [title, setTitle] = useState('');
  const [score, setScore] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const data = useFetch(() => api.certificates(), []);
  const create = async () => {
    if (!title.trim()) { setNotice('Name the achievement first.'); return; }
    setBusy(true); setNotice('');
    try {
      await api.certificateCreate({
        title: title.trim(),
        score: score.trim() ? Number(score) : undefined,
      });
      setTitle(''); setScore('');
      data.refresh();
    } catch (e) {
      setNotice(errText(e, 'Certificate did not generate.'));
    } finally { setBusy(false); }
  };
  return (
    <Screen title="Certificates" subtitle="Your achievements, beautifully kept."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <Glass style={{ padding: 18, gap: 4, marginBottom: 16 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>
          Generate a certificate
        </Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginBottom: 8 }}>
          For a mock test, challenge or milestone you completed.
        </Text>
        <Field label="Achievement" value={title} onChangeText={setTitle}
          placeholder="e.g. Class 10 Mock Test Champion" />
        <Field label="Score (optional)" value={score} onChangeText={setScore}
          placeholder="e.g. 92" keyboardType="decimal-pad" />
        <PrimaryButton label="Generate certificate" loading={busy} onPress={create} />
        <Notice text={notice} tone="error" />
      </Glass>
      {data.loading && <Skeleton height={180} />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && (data.data?.length ?? 0) === 0 && (
        <EmptyState title="No certificates yet"
          body="Complete a challenge and generate your first one above." />
      )}
      <View style={{ gap: 16 }}>
        {data.data?.map((c, i) => (
          <Rise key={c.id} index={i % 6}>
            <Glass strong style={[styles.certificate, { borderColor: t.mint }]}>
              <Award size={34} color={t.coral} />
              <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted, letterSpacing: 2 }}>
                THE SUCCESS SQUAD · WITH ABHISHEK SIR
              </Text>
              <Text style={{ fontFamily: FONT_DISPLAY_X, fontSize: 24, color: t.ink, textAlign: 'center' }}>
                Certificate of Achievement
              </Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
                Proudly presented to
              </Text>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: t.mint, textAlign: 'center' }}>
                {c.name ?? user?.name ?? profile.name ?? 'Student'}
              </Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.ink, textAlign: 'center', lineHeight: 22 }}>
                {c.title}{c.score !== undefined && c.score !== '' ? ` · Score ${c.score}` : ''}
              </Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint }}>
                {[c.issuedAt ? fmtWhen(c.issuedAt) : null, `Code ${c.code}`].filter(Boolean).join(' · ')}
              </Text>
              <SmallButton label="Share / copy certificate" onPress={async () => {
                const msg = await copyOrShare(
                  `🏆 ${c.name ?? user?.name ?? 'I'} earned "${c.title}"`
                  + `${c.score !== undefined && c.score !== '' ? ` with score ${c.score}` : ''}`
                  + ` at The Success Squad with Abhishek Sir. Certificate code: ${c.code}`,
                  'My Success Squad certificate');
                setNotice(msg);
              }} />
            </Glass>
          </Rise>
        ))}
      </View>
      <Notice text={notice} />
    </Screen>
  );
}

/* ---------------- Badges & streak ---------------- */
export function BadgesScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const layout = useLayout();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const data = useFetch(() => api.achievements(), []);
  const a = data.data;
  const progress = a?.levelProgress !== undefined
    ? Math.min(1, Math.max(0, a.levelProgress > 1 ? a.levelProgress / 100 : a.levelProgress))
    : (a?.xp !== undefined && a?.nextLevelXp ? Math.min(1, a.xp / a.nextLevelXp) : 0);
  const freeze = async () => {
    setBusy(true); setNotice('');
    try {
      const r = await api.streakFreezeUse();
      setNotice(`Streak freeze used${r.streakFreezes !== undefined ? ` — ${r.streakFreezes} left` : ''}. Your streak is safe today.`);
      data.refresh();
    } catch (e) {
      setNotice(errText(e, 'Streak freeze could not be used.'));
    } finally { setBusy(false); }
  };
  return (
    <Screen title="Badges & streak" subtitle="XP, levels and the badges you have earned."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {data.loading && <Skeleton height={180} />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {a && (
        <>
          <Glass strong style={{ padding: 22, alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <ProgressRing progress={progress} size={140}>
              <View style={{ alignItems: 'center' }}>
                <Text style={{ fontFamily: FONT_DISPLAY_X, fontSize: 30, color: t.ink }}>
                  Lv {a.level ?? 1}
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
                  {(a.xp ?? 0).toLocaleString('en-IN')} XP
                </Text>
              </View>
            </ProgressRing>
            {a.nextLevelXp ? (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
                {Math.max(0, a.nextLevelXp - (a.xp ?? 0)).toLocaleString('en-IN')} XP to the next level
              </Text>
            ) : null}
            <View style={[toolStyles.rowCenter, { flexWrap: 'wrap', justifyContent: 'center' }]}>
              <View style={toolStyles.rowCenter}>
                <Flame size={20} color={t.coral} />
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
                  {a.streak ?? 0} day streak
                </Text>
              </View>
              <View style={toolStyles.rowCenter}>
                <Snowflake size={19} color={t.ice} />
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
                  {a.streakFreezes ?? 0} freezes
                </Text>
              </View>
            </View>
            <PrimaryButton label={busy ? 'Using freeze…' : 'Use a streak freeze'}
              loading={busy} disabled={!a.streakFreezes} onPress={freeze} />
            {!a.streakFreezes && (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                Earn freezes by keeping your streak alive.
              </Text>
            )}
            <Notice text={notice} />
          </Glass>
          <SectionTitle>Badges</SectionTitle>
          {a.badges.length === 0 ? (
            <EmptyState title="No badges yet"
              body="Practice, finish assignments and join live classes to earn your first badge." />
          ) : (
            <View style={toolStyles.tileGrid}>
              {a.badges.map((b, i) => (
                <Rise key={b.id} index={i % 10}
                  style={{ width: layout.mobile ? colWidth(2) : colWidth(layout.desktop ? 4 : 3) }}>
                  <Glass strong={!!b.earned}
                    style={[styles.badgeCard, b.earned ? { borderColor: t.mint } : { opacity: 0.65 }]}>
                    <View style={[styles.badgeIcon, {
                      backgroundColor: b.earned ? t.mint : t.chip, borderColor: t.border,
                    }]}>
                      {b.earned
                        ? <Trophy size={24} color={t.onAccent} />
                        : <Lock size={22} color={t.muted} />}
                    </View>
                    <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 15, color: t.ink, textAlign: 'center' }}>
                      {b.title}
                    </Text>
                    {b.description ? (
                      <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted, textAlign: 'center', lineHeight: 17 }}>
                        {b.description}
                      </Text>
                    ) : null}
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: b.earned ? t.mint : t.faint }}>
                      {b.earned ? `Earned${b.earnedAt ? ` · ${fmtWhen(b.earnedAt)}` : ''}` : 'Locked'}
                      {b.xp ? ` · ${b.xp} XP` : ''}
                    </Text>
                  </Glass>
                </Rise>
              ))}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

export { Copy, Download, ShieldCheck };

const styles = StyleSheet.create({
  answerBox: { padding: 14, borderRadius: 14, borderWidth: 1, gap: 5 },
  pollOption: { padding: 14, borderRadius: 15, borderWidth: 1, gap: 8, minHeight: 52, justifyContent: 'center' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, minHeight: 56 },
  pinDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 2 },
  pinGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, width: 252, justifyContent: 'center' },
  pinKey: {
    width: 72, height: 60, borderRadius: 18, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  elementCell: {
    padding: 10, gap: 2, alignItems: 'center', marginBottom: 10, minHeight: 92,
    justifyContent: 'center',
  },
  elementBig: {
    width: 92, height: 92, borderRadius: 18, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  modalWrap: {
    flex: 1, backgroundColor: 'rgba(2,10,11,0.72)', alignItems: 'center',
    justifyContent: 'center', padding: 20,
  },
  modalCard: { width: '100%', maxWidth: 520, padding: 22, gap: 14 },
  iconBtn: {
    width: 44, height: 44, borderRadius: 13, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  optionRow: {
    minHeight: 54, borderRadius: 15, borderWidth: 1, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  certificate: {
    padding: 28, gap: 10, alignItems: 'center', borderWidth: 2,
  },
  badgeCard: {
    padding: 18, gap: 8, alignItems: 'center', marginBottom: 12,
    minHeight: 168, height: '100%',
  },
  badgeIcon: {
    width: 54, height: 54, borderRadius: 27, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
});

/* ---------------- Parent view ---------------- */
export function ParentScreen({ nav }: { nav: Nav }) {
  const { t, profile, user } = useStore();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const data = useFetch(() => api.parentSummary(), []);
  const s = data.data;
  const share = async () => {
    setBusy(true); setNotice('');
    try {
      const r = await api.parentShareLink();
      const link = r.url ?? r.link ?? (r.code ? `Parent code: ${r.code}` : '');
      if (!link) { setNotice('Server did not return a share link. Try again.'); return; }
      setNotice(await copyOrShare(link, 'Success Squad parent view'));
    } catch (e) {
      setNotice(errText(e, 'Share link could not be created.'));
    } finally { setBusy(false); }
  };
  const stats: [string, string][] = s ? [
    ['XP earned', `${s.xp ?? 0}`],
    ['Day streak', `${s.streak ?? 0}`],
    ['Assignments done', s.assignmentsTotal !== undefined
      ? `${s.assignmentsDone ?? 0} / ${s.assignmentsTotal}` : `${s.assignmentsDone ?? 0}`],
    ['Focus minutes', `${s.focusMinutes ?? 0}`],
    ...(s.accuracy !== undefined ? [['Practice accuracy', `${s.accuracy}%`] as [string, string]] : []),
  ] : [];
  return (
    <Screen title="Parent view" subtitle="A clear progress summary to share with parents."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {data.loading && <Skeleton height={160} />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {s && (
        <>
          <Glass strong style={{ padding: 22, gap: 6, marginBottom: 14 }}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>
              {s.name ?? user?.name ?? profile.name ?? 'Student'}
            </Text>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
              Class {s.classLevel ?? profile.classLevel} · The Success Squad with Abhishek Sir
            </Text>
          </Glass>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
            {stats.map(([label, value]) => (
              <StatPill key={label} label={label} value={value} />
            ))}
          </View>
          {(s.recent?.length ?? 0) > 0 && (
            <>
              <SectionTitle>Recent activity</SectionTitle>
              <Glass style={{ padding: 16, gap: 10, marginBottom: 14 }}>
                {s.recent?.map((line, i) => (
                  <Text key={i} style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 20 }}>
                    · {line}
                  </Text>
                ))}
              </Glass>
            </>
          )}
        </>
      )}
      <PrimaryButton label={busy ? 'Creating link…' : 'Copy parent share link'}
        loading={busy} onPress={share} />
      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19, marginTop: 10 }}>
        The link lets a parent see this summary without your password. Create a new
        link any time to replace the old one.
      </Text>
      <Notice text={notice} />
    </Screen>
  );
}

/* ---------------- Doubt inbox ---------------- */
export function DoubtsScreen({ nav }: { nav: Nav }) {
  const { t, user, profile } = useStore();
  const staff = isStaff(user);
  const [question, setQuestion] = useState('');
  const [subject, setSubject] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const subjects = useSubjects(profile.classLevel);
  const data = useFetch(
    () => (staff ? api.adminDoubts() : api.doubtsMine()), [staff]);
  const ask = async () => {
    if (!question.trim()) { setNotice('Write your doubt first.'); return; }
    setBusy(true); setNotice('');
    try {
      await api.doubtCreate({
        question: question.trim(), subject: subject || undefined,
        classLevel: profile.classLevel,
      });
      setQuestion('');
      setNotice('Doubt sent. The answer will appear here.');
      data.refresh();
    } catch (e) {
      setNotice(errText(e, 'Doubt did not send.'));
    } finally { setBusy(false); }
  };
  const answer = async (id: string) => {
    const text = (answers[id] ?? '').trim();
    if (!text) { setNotice('Write the answer first.'); return; }
    try {
      await api.adminDoubtAnswer(id, text);
      setNotice('Answer sent to the student.');
      data.refresh();
    } catch (e) {
      setNotice(errText(e, 'Answer did not send.'));
    }
  };
  return (
    <Screen title={staff ? 'Doubt inbox' : 'Ask a doubt'}
      subtitle={staff ? 'Student doubts waiting for your answer.' : 'Stuck on something? Ask Sir directly.'}
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {!staff && (
        <Glass strong style={{ padding: 18, gap: 4, marginBottom: 16 }}>
          <Field label="Your doubt" value={question} onChangeText={setQuestion}
            placeholder="e.g. Why does the moon change shape?" multiline />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
            <Chip label="Any subject" active={!subject} onPress={() => setSubject('')} />
            {subjects.map((s) => (
              <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
            ))}
          </ScrollView>
          <PrimaryButton label="Send doubt" loading={busy} onPress={ask} />
        </Glass>
      )}
      <Notice text={notice} tone={notice.includes('did not') || notice.includes('first') ? 'error' : 'ok'} />
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && (data.data?.length ?? 0) === 0 && (
        <EmptyState title={staff ? 'Inbox is clear' : 'No doubts yet'}
          body={staff ? 'New student doubts land here.' : 'Your questions and Sir’s answers will live here.'} />
      )}
      <View style={{ gap: 12 }}>
        {data.data?.map((d) => (
          <Glass key={d.id} strong={!!d.answer} style={{ padding: 18, gap: 8 }}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.coral }}>
              {[d.authorName, d.classLevel ? `Class ${d.classLevel}` : null, d.subject,
                d.createdAt ? fmtWhen(d.createdAt) : null].filter(Boolean).join(' · ')}
            </Text>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 16, color: t.ink, lineHeight: 23 }}>
              {d.question}
            </Text>
            {d.answer ? (
              <View style={[styles.answerBox, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.mint }}>
                  {d.answeredBy ? `Answer by ${d.answeredBy}` : 'Answer'}
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 21 }}>
                  {d.answer}
                </Text>
              </View>
            ) : staff ? (
              <>
                <Field label="Your answer" value={answers[d.id] ?? ''}
                  onChangeText={(v) => setAnswers((a) => ({ ...a, [d.id]: v }))}
                  placeholder="Explain it simply…" multiline />
                <PrimaryButton label="Send answer" onPress={() => answer(d.id)} />
              </>
            ) : (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
                Waiting for an answer…
              </Text>
            )}
          </Glass>
        ))}
      </View>
    </Screen>
  );
}

/* ---------------- Community polls ---------------- */
export function PollsScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const [question, setQuestion] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const data = useFetch(() => api.polls(), []);
  const create = async () => {
    const options = optionsText.split('\n').map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || options.length < 2) {
      setNotice('Add a question and at least two options (one per line).');
      return;
    }
    setBusy(true); setNotice('');
    try {
      await api.pollCreate({ question: question.trim(), options });
      setQuestion(''); setOptionsText('');
      data.refresh();
    } catch (e) {
      setNotice(errText(e, 'Poll did not publish.'));
    } finally { setBusy(false); }
  };
  const vote = async (pollId: string, idx: number) => {
    try {
      await api.pollVote(pollId, idx);
      data.refresh();
    } catch (e) {
      setNotice(errText(e, 'Vote did not save.'));
    }
  };
  return (
    <Screen title="Community polls" subtitle="Vote, then see how the squad thinks."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <Glass strong style={{ padding: 18, gap: 4, marginBottom: 16 }}>
        <Field label="Poll question" value={question} onChangeText={setQuestion}
          placeholder="e.g. Best time for live class?" />
        <Field label="Options (one per line)" value={optionsText} onChangeText={setOptionsText}
          placeholder={'Morning\nEvening\nNight'} multiline />
        <PrimaryButton label="Publish poll" loading={busy} onPress={create} />
        <Notice text={notice} tone="error" />
      </Glass>
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && (data.data?.length ?? 0) === 0 && (
        <EmptyState title="No polls yet" body="Publish the first poll above." />
      )}
      <View style={{ gap: 14 }}>
        {data.data?.map((poll) => {
          const total = poll.totalVotes
            ?? poll.options.reduce((sum, o) => sum + (o.votes ?? 0), 0);
          const voted = poll.myVote !== null && poll.myVote !== undefined;
          return (
            <Glass key={poll.id} style={{ padding: 18, gap: 12 }}>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink, lineHeight: 23 }}>
                {poll.question}
              </Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                {[poll.authorName, `${total} vote${total === 1 ? '' : 's'}`,
                  poll.createdAt ? fmtWhen(poll.createdAt) : null].filter(Boolean).join(' · ')}
              </Text>
              {poll.options.map((option, idx) => {
                const mine = voted && (poll.myVote === idx || poll.myVote === option.id);
                const pct = total ? Math.round(((option.votes ?? 0) / total) * 100) : 0;
                return (
                  <Press key={option.id ?? idx} onPress={() => vote(poll.id, idx)}
                    label={`Vote ${option.text}`}>
                    <View style={[styles.pollOption, {
                      borderColor: mine ? t.mint : t.border,
                      backgroundColor: mine ? t.chip : 'transparent',
                    }]}>
                      <View style={[toolStyles.rowCenter, { justifyContent: 'space-between' }]}>
                        <Text style={{ fontFamily: FONT_MED, fontSize: 15, color: t.ink, flex: 1 }}>
                          {option.text}{mine ? ' ✓' : ''}
                        </Text>
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.muted }}>
                          {voted || total ? `${pct}% · ${option.votes ?? 0}` : ''}
                        </Text>
                      </View>
                      {(voted || total > 0) && (
                        <AnimatedBar progress={pct / 100} color={mine ? t.mint : t.ice} height={7} />
                      )}
                    </View>
                  </Press>
                );
              })}
            </Glass>
          );
        })}
      </View>
    </Screen>
  );
}

/* ---------------- Events ---------------- */
export function EventsScreen({ nav }: { nav: Nav }) {
  const { t, user, profile } = useStore();
  const staff = isStaff(user);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [when, setWhen] = useState('');
  const [location, setLocation] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const data = useFetch(() => api.events(), []);
  const create = async () => {
    if (!title.trim()) { setNotice('Give the event a title.'); return; }
    let at: string | undefined;
    if (when.trim()) {
      const d = new Date(when.trim().replace(' ', 'T'));
      if (Number.isNaN(d.getTime())) {
        setNotice('Date/time must look like 2026-12-20 17:00.');
        return;
      }
      at = d.toISOString();
    }
    setBusy(true); setNotice('');
    try {
      await api.adminEventCreate({
        title: title.trim(), description: description.trim() || undefined,
        at, location: location.trim() || undefined, classLevel: profile.classLevel,
      });
      setTitle(''); setDescription(''); setWhen(''); setLocation('');
      setNotice('Event published.');
      data.refresh();
    } catch (e) {
      setNotice(errText(e, 'Event did not publish.'));
    } finally { setBusy(false); }
  };
  const sorted = [...(data.data ?? [])].sort(
    (a, b) => (a.at ?? a.date ?? '9999').localeCompare(b.at ?? b.date ?? '9999'));
  return (
    <Screen title="Events" subtitle="Tests, workshops and squad meetups."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {staff && (
        <Glass strong style={{ padding: 18, gap: 4, marginBottom: 16 }}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink, marginBottom: 8 }}>
            Create event (Class {profile.classLevel})
          </Text>
          <Field label="Title" value={title} onChangeText={setTitle}
            placeholder="e.g. Sunday Mock Test Marathon" />
          <Field label="Details" value={description} onChangeText={setDescription}
            placeholder="What, where, what to bring…" multiline />
          <Field label="When (YYYY-MM-DD HH:MM)" value={when} onChangeText={setWhen}
            placeholder="2026-12-20 17:00" autoCapitalize="none" />
          <Field label="Location (optional)" value={location} onChangeText={setLocation}
            placeholder="Live in app / school hall" />
          <PrimaryButton label="Publish event" loading={busy} onPress={create} />
        </Glass>
      )}
      <Notice text={notice} tone={notice.includes('published') ? 'ok' : 'error'} />
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && sorted.length === 0 && (
        <EmptyState title="No events scheduled"
          body="Tests and workshops will be announced here." />
      )}
      <View style={{ gap: 12 }}>
        {sorted.map((e) => (
          <Glass key={e.id} style={{ padding: 18, gap: 6 }}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>{e.title}</Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.ice }}>
              {[e.at ?? e.date ? fmtWhen(e.at ?? e.date) : null,
                e.at ?? e.date ? fmtDay(e.at ?? e.date) : null,
                e.location, e.classLevel ? `Class ${e.classLevel}` : null]
                .filter(Boolean).join(' · ')}
            </Text>
            {e.description ? (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
                {e.description}
              </Text>
            ) : null}
          </Glass>
        ))}
      </View>
    </Screen>
  );
}

/* ---- Saved-pack study mode (Wave 11) ----
 * Studies a downloaded pack entirely from its saved bundle: notes,
 * flashcards, questions and formulas render from AsyncStorage data with
 * no network calls. */
type StudyTab = 'notes' | 'flashcards' | 'questions' | 'formulas';

export function SavedPackStudy({ pack, onClose }: {
  pack: SavedPack; onClose: () => void;
}) {
  const { t } = useStore();
  const layout = useLayout();
  const notes = useMemo(() => studyNotes(pack.bundle), [pack]);
  const cards = useMemo(() => studyFlashcards(pack.bundle), [pack]);
  const questions = useMemo(() => studyQuestions(pack.bundle), [pack]);
  const formulas = useMemo(() => studyFormulas(pack.bundle), [pack]);
  const counts = useMemo(() => packStudyCounts(pack.bundle), [pack]);
  const [tab, setTab] = useState<StudyTab>('notes');

  /* notes state */
  const [noteQuery, setNoteQuery] = useState('');
  const [openNoteId, setOpenNoteId] = useState('');
  const shownNotes = searchPackNotes(notes, noteQuery);
  const openNote = notes.find((n) => n.id === openNoteId);
  const openNoteIdx = shownNotes.findIndex((n) => n.id === openNoteId);

  /* flashcards state */
  const [deck, setDeck] = useState<PackFlashcard[]>(cards);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [missed, setMissed] = useState<PackFlashcard[]>([]);
  const card = deck[cardIdx];
  const deckDone = deck.length > 0 && cardIdx >= deck.length;
  const judgeCard = (ok: boolean) => {
    if (!card) return;
    if (ok) setKnown((k) => k + 1);
    else setMissed((m) => [...m, card]);
    setFlipped(false);
    setCardIdx((i) => i + 1);
  };
  const restartDeck = (next: PackFlashcard[]) => {
    setDeck(next); setCardIdx(0); setFlipped(false); setKnown(0); setMissed([]);
  };

  /* questions state */
  const [qIdx, setQIdx] = useState(0);
  const [qScore, setQScore] = useState(0);
  const [qAnswered, setQAnswered] = useState(false);
  const [qSession, setQSession] = useState(0);
  const question = questions[qIdx];
  const questionsDone = questions.length > 0 && qIdx >= questions.length;

  const tabs: { id: StudyTab; label: string }[] = [
    { id: 'notes', label: `Notes (${counts.notes})` },
    { id: 'flashcards', label: `Flashcards (${counts.flashcards})` },
    { id: 'questions', label: `Questions (${counts.questions})` },
    { id: 'formulas', label: `Formulas (${counts.formulas})` },
  ];
  const muted = { fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 } as const;

  return (
    <View style={{ gap: 14 }}>
      <Glass strong style={{ padding: 18, gap: 8 }}>
        <Text accessibilityRole="header"
          style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>
          {pack.title}
        </Text>
        <Text style={muted}>
          Studying from this device — no internet needed. {packSummary(pack.counts)}.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <SmallButton label="Back to packs" onPress={onClose} />
        </View>
      </Glass>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}>
        {tabs.map((item) => (
          <Chip key={item.id} label={item.label} active={tab === item.id}
            onPress={() => setTab(item.id)} />
        ))}
      </ScrollView>

      {tab === 'notes' && (
        notes.length === 0 ? (
          <EmptyState title="No notes in this pack"
            body="This saved pack has no chapter notes. Try its flashcards or questions." />
        ) : openNote ? (
          <Glass strong style={{ padding: 18, gap: 8 }}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.coral }}>
              {[`Class ${pack.classLevel}`, pack.subject,
                openNote.chapter ? `Chapter ${openNote.chapter}` : null,
                openNote.book].filter(Boolean).join(' · ')}
            </Text>
            <Text accessibilityRole="header"
              style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>
              {openNote.title}
            </Text>
            {openNote.summary ? <Text style={muted}>{openNote.summary}</Text> : null}
            {openNote.keyPoints.length > 0 && (
              <>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, marginTop: 8 }}>
                  Key points
                </Text>
                {openNote.keyPoints.map((k) => (
                  <Text key={k} style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 21 }}>
                    {`•  ${k}`}
                  </Text>
                ))}
              </>
            )}
            {openNote.terms.length > 0 && (
              <>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, marginTop: 8 }}>
                  Important terms
                </Text>
                {openNote.terms.map((term) => (
                  <Text key={term.term} style={muted}>
                    <Text style={{ fontFamily: FONT_SEMI, color: t.mint }}>{term.term}</Text>
                    {` — ${term.meaning}`}
                  </Text>
                ))}
              </>
            )}
            {openNote.traps.length > 0 && (
              <>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, marginTop: 8 }}>
                  Common exam traps
                </Text>
                {openNote.traps.map((trap) => (
                  <Text key={trap}
                    style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.coral, lineHeight: 21 }}>
                    {`•  ${trap}`}
                  </Text>
                ))}
              </>
            )}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
              <SmallButton label="All notes" onPress={() => setOpenNoteId('')} />
              <SmallButton label="Previous note" disabled={openNoteIdx <= 0}
                onPress={() => setOpenNoteId(shownNotes[openNoteIdx - 1]?.id ?? '')} />
              <SmallButton label="Next note"
                disabled={openNoteIdx < 0 || openNoteIdx >= shownNotes.length - 1}
                onPress={() => setOpenNoteId(shownNotes[openNoteIdx + 1]?.id ?? '')} />
            </View>
          </Glass>
        ) : (
          <View style={{ gap: 10 }}>
            <Field label="Search saved notes" value={noteQuery}
              onChangeText={setNoteQuery} placeholder="Chapter, topic or keyword…"
              autoCapitalize="none" returnKeyType="search" />
            {shownNotes.length === 0 && (
              <EmptyState title="No saved notes match"
                body="Try another keyword, or clear the search to see every note." />
            )}
            {shownNotes.map((note) => (
              <Press key={note.id} onPress={() => setOpenNoteId(note.id)}
                label={`Read note: ${note.title}`}
                hint="Opens the full saved chapter note">
                <Glass style={{ padding: 16, gap: 4 }}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.coral }}>
                    {[note.chapter ? `Chapter ${note.chapter}` : null, note.book]
                      .filter(Boolean).join(' · ')}
                  </Text>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 16, color: t.ink }}>
                    {note.title}
                  </Text>
                  {note.summary ? (
                    <Text numberOfLines={2} style={muted}>{note.summary}</Text>
                  ) : null}
                </Glass>
              </Press>
            ))}
          </View>
        )
      )}

      {tab === 'flashcards' && (
        cards.length === 0 ? (
          <EmptyState title="No flashcards in this pack"
            body="This saved pack has no flashcards. Try its notes or questions." />
        ) : deckDone ? (
          <Glass strong style={{ padding: 24, alignItems: 'center', gap: 12 }}>
            <ProgressRing progress={deck.length ? known / deck.length : 0} size={110}>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>
                {known}/{deck.length}
              </Text>
            </ProgressRing>
            <Text accessibilityRole="header"
              style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>
              Deck done
            </Text>
            <Text style={[muted, { textAlign: 'center' }]}>
              {missed.length === 0
                ? 'Every saved card known. Nice offline revision.'
                : `${missed.length} card${missed.length === 1 ? '' : 's'} to revisit from this pack.`}
            </Text>
            <View style={{ alignSelf: 'stretch', gap: 10 }}>
              {missed.length > 0 && (
                <PrimaryButton label={`Retry the ${missed.length} missed`}
                  onPress={() => restartDeck(missed)} />
              )}
              <PrimaryButton label="Restart deck" onPress={() => restartDeck(cards)} />
            </View>
          </Glass>
        ) : card ? (
          <View style={{ gap: 14 }}>
            <Text accessibilityLabel={`Flashcard ${cardIdx + 1} of ${deck.length}, ${known} known`}
              style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
              Card {cardIdx + 1} of {deck.length} · known {known}
            </Text>
            <AnimatedBar progress={cardIdx / Math.max(deck.length, 1)} />
            <Press onPress={() => setFlipped((f) => !f)}
              label={flipped ? 'Show flashcard question' : 'Reveal flashcard answer'}>
              <FlipCard flipped={flipped} height={layout.desktop ? 320 : 280}
                front={(
                  <Glass strong style={{ flex: 1, padding: 22, gap: 10, alignItems: 'center', justifyContent: 'center' }}>
                    {card.chapterTitle ? (
                      <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted }}>
                        {pack.subject} · {card.chapterTitle}
                      </Text>
                    ) : null}
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 19, color: t.ink, lineHeight: 28, textAlign: 'center' }}>
                      {card.front}
                    </Text>
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint }}>
                      Tap to flip
                    </Text>
                  </Glass>
                )}
                back={(
                  <Glass strong style={{ flex: 1, padding: 22, gap: 10, alignItems: 'center', justifyContent: 'center', borderColor: t.mint }}>
                    <Check size={26} color={t.mint} />
                    <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink, lineHeight: 28, textAlign: 'center' }}>
                      {card.back}
                    </Text>
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint }}>
                      Tap to flip back
                    </Text>
                  </Glass>
                )} />
            </Press>
            {flipped ? (
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton coral label="Don't know yet" onPress={() => judgeCard(false)} />
                </View>
                <View style={{ flex: 1 }}>
                  <PrimaryButton label="I know this" onPress={() => judgeCard(true)} />
                </View>
              </View>
            ) : (
              <PrimaryButton label="Reveal answer" onPress={() => setFlipped(true)} />
            )}
          </View>
        ) : null
      )}

      {tab === 'questions' && (
        questions.length === 0 ? (
          <EmptyState title="No questions in this pack"
            body="This saved pack has no answerable questions. Try its notes or flashcards." />
        ) : questionsDone ? (
          <Glass strong style={{ padding: 24, alignItems: 'center', gap: 12 }}>
            <ProgressRing progress={questions.length ? qScore / questions.length : 0} size={110}>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>
                {qScore}/{questions.length}
              </Text>
            </ProgressRing>
            <Text accessibilityRole="header"
              style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>
              Saved questions done
            </Text>
            <Text style={[muted, { textAlign: 'center' }]}>
              Answered entirely from the pack saved on this device.
            </Text>
            <View style={{ alignSelf: 'stretch' }}>
              <PrimaryButton label="Attempt again" onPress={() => {
                setQIdx(0); setQScore(0); setQAnswered(false);
                setQSession((s) => s + 1);
              }} />
            </View>
          </Glass>
        ) : question ? (
          <View style={{ gap: 14 }}>
            <Text accessibilityLabel={`Question ${qIdx + 1} of ${questions.length}, score ${qScore}`}
              style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
              Question {qIdx + 1} of {questions.length} · Score {qScore}
            </Text>
            <AnimatedBar progress={qIdx / Math.max(questions.length, 1)} color={t.ice} />
            <QuestionCard key={`${question.id}-${qSession}`} q={question}
              onAnswered={(ok) => {
                setQAnswered(true);
                if (ok) setQScore((s) => s + 1);
              }} />
            {qAnswered && (
              <PrimaryButton
                label={qIdx + 1 >= questions.length ? 'See result' : 'Next question'}
                onPress={() => { setQAnswered(false); setQIdx((i) => i + 1); }} />
            )}
          </View>
        ) : null
      )}

      {tab === 'formulas' && (
        formulas.length === 0 ? (
          <EmptyState title="No formulas in this pack"
            body="This saved pack has no formulas. Try its notes or flashcards." />
        ) : (
          <View style={{ gap: 10 }}>
            {formulas.map((f) => (
              <Glass key={`${f.name}-${f.expression}`} style={{ padding: 16, gap: 4 }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>{f.name}</Text>
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.mint }}>
                  {f.expression}
                </Text>
                {f.note ? <Text style={muted}>{f.note}</Text> : null}
                {f.example ? <Text style={muted}>{`Example: ${f.example}`}</Text> : null}
              </Glass>
            ))}
          </View>
        )
      )}
    </View>
  );
}

/* ---------------- Offline packs ---------------- */
export function OfflineScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const [notice, setNotice] = useState('');
  const [cls, setCls] = useState<number>(profile.classLevel || 10);
  const [saved, setSaved] = useState<SavedPack[]>([]);
  const [busyId, setBusyId] = useState('');
  const [studyId, setStudyId] = useState('');
  const data = useFetch(() => api.offlinePacks(cls), [cls]);

  useEffect(() => {
    AsyncStorage.getItem(OFFLINE_KEY)
      .then((raw) => setSaved(parseSavedPacks(raw)))
      .catch(() => setSaved([]));
  }, []);

  const persist = async (next: SavedPack[]) => {
    setSaved(next);
    try { await AsyncStorage.setItem(OFFLINE_KEY, JSON.stringify(next)); } catch { /* device full */ }
  };

  const download = async (classLevel: number, subject: string, id: string) => {
    setBusyId(id);
    setNotice('');
    try {
      const bundle = normaliseBundle(await api.offlinePackBundle(classLevel, subject));
      if (!bundle) throw new Error('That pack came back empty. Try again shortly.');
      const pack = makeSavedPack(bundle, new Date().toISOString());
      await persist(upsertSavedPack(saved, pack));
      setNotice(`${pack.title} saved on this device (${formatBytes(pack.bytes)}). It opens here with no internet.`);
    } catch (e) {
      setNotice(errText(e, 'Could not download that pack. Check your connection and retry.'));
    } finally {
      setBusyId('');
    }
  };

  const studyPack = saved.find((pack) => pack.id === studyId);
  return (
    <Screen title="Offline packs" subtitle="Download a class + subject bundle and study with no internet."
      onBack={studyPack ? () => setStudyId('') : nav.pop}
      onRefresh={data.refresh} refreshing={data.refreshing}>
      {studyPack ? (
        <SavedPackStudy key={studyPack.id} pack={studyPack}
          onClose={() => setStudyId('')} />
      ) : (<>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((c) => (
          <Chip key={c} label={`Class ${c}`} active={cls === c} onPress={() => setCls(c)} />
        ))}
      </ScrollView>

      <SectionTitle>{`Saved on this device (${saved.length})`}</SectionTitle>
      {saved.length === 0 ? (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
          Nothing saved yet. Download a pack below and its notes, flashcards,
          questions and formulas stay on this device.
        </Text>
      ) : (
        <View style={{ gap: 12 }}>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint }}>
            {`Total saved: ${formatBytes(totalSavedBytes(saved))}`}
          </Text>
          {saved.map((pack) => (
            <Glass key={pack.id} style={{ padding: 18, gap: 8 }}>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>{pack.title}</Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
                {`${packSummary(pack.counts)} · ${formatBytes(pack.bytes)}`}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <SmallButton label="Study saved pack"
                  onPress={() => setStudyId(pack.id)} />
                <SmallButton label="Export pack file" onPress={async () => {
                  setNotice(await downloadOrShareJson(pack.bundle, `${pack.id}.json`));
                }} />
                <SmallButton label="Delete saved pack" coral onPress={async () => {
                  await persist(removeSavedPack(saved, pack.id));
                  setNotice(`${pack.title} removed from this device.`);
                }} />
              </View>
            </Glass>
          ))}
        </View>
      )}

      <SectionTitle>{`Class ${cls} packs`}</SectionTitle>
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && (data.data?.length ?? 0) === 0 && (
        <EmptyState title="No offline packs yet"
          body={`No packs are published for Class ${cls} yet. Try another class above.`} />
      )}
      <View style={{ gap: 12 }}>
        {data.data?.map((pack) => {
          const already = saved.some((p) => p.id === pack.id);
          return (
            <Glass key={pack.id} style={{ padding: 18, gap: 8 }}>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>{pack.title}</Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
                {pack.counts ? packSummary(pack.counts) : (pack.description ?? '')}
              </Text>
              <SmallButton
                label={busyId === pack.id ? 'Downloading…'
                  : already ? 'Download again (refresh saved pack)' : 'Download pack to this device'}
                disabled={busyId === pack.id}
                onPress={() => {
                  if (pack.classLevel && pack.subject) {
                    void download(pack.classLevel, pack.subject, pack.id);
                  }
                }} />
            </Glass>
          );
        })}
      </View>
      <Notice text={notice} />
      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint, lineHeight: 19, marginTop: 8 }}>
        Honest limit: notes, flashcards, questions and formulas are saved in
        full. Books and papers are large files, so the pack keeps their
        download links instead of the files themselves.
      </Text>
      </>)}
    </Screen>
  );
}

/* ---------------- Accessibility + PIN lock + data export ---------------- */
export function PinPad({ title, subtitle, onComplete, error }: {
  title: string; subtitle: string; onComplete: (pin: string) => void; error?: string;
}) {
  const { t } = useStore();
  const [pin, setPin] = useState('');
  const press = (d: string) => {
    if (d === '⌫') { setPin((p) => p.slice(0, -1)); return; }
    const next = (pin + d).slice(0, 4);
    setPin(next);
    if (next.length === 4) {
      onComplete(next);
      setTimeout(() => setPin(''), 150);
    }
  };
  return (
    <View style={{ alignItems: 'center', gap: 14 }}>
      <Lock size={30} color={t.mint} />
      <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink, textAlign: 'center' }}>
        {title}
      </Text>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, textAlign: 'center', lineHeight: 20 }}>
        {subtitle}
      </Text>
      <View style={toolStyles.rowCenter}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.pinDot, {
            backgroundColor: i < pin.length ? t.mint : 'transparent', borderColor: t.border,
          }]} />
        ))}
      </View>
      {error ? (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.danger }}>{error}</Text>
      ) : null}
      <View style={styles.pinGrid}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((d, i) => (
          d === '' ? <View key={i} style={styles.pinKey} /> : (
            <Press key={i} onPress={() => press(d)} label={d === '⌫' ? 'Delete digit' : `Digit ${d}`}>
              <View style={[styles.pinKey, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>{d}</Text>
              </View>
            </Press>
          )
        ))}
      </View>
    </View>
  );
}

export function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { t, pinHash } = useStore();
  const [error, setError] = useState('');
  return (
    <View style={{ flex: 1, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Glass strong style={{ padding: 28, width: '100%', maxWidth: 420 }}>
        <PinPad title="App locked" subtitle="Enter your 4-digit PIN to continue."
          error={error}
          onComplete={(pin) => {
            if (pinHash && hashPin(pin) === pinHash) { setError(''); onUnlock(); }
            else setError('Wrong PIN. Try again.');
          }} />
      </Glass>
    </View>
  );
}

export function AccessibilityScreen({ nav }: { nav: Nav }) {
  const { t, settings, setSettings, pinHash, setPinHash } = useStore();
  const [notice, setNotice] = useState('');
  const [pinStage, setPinStage] = useState<'idle' | 'set' | 'confirm' | 'remove'>('idle');
  const [pendingPin, setPendingPin] = useState('');
  const [exporting, setExporting] = useState(false);
  const scales = [0.9, 1, 1.1, 1.2, 1.3];
  const toggleRow = (
    label: string, body: string, value: boolean, onChange: (v: boolean) => void,
  ) => (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: FONT_MED, fontSize: 15, color: t.ink }}>{label}</Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 18 }}>{body}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label}
        trackColor={{ true: t.mint, false: t.border }} thumbColor="#FFFFFF" />
    </View>
  );
  const exportData = async () => {
    setExporting(true); setNotice('');
    try {
      const data = await api.exportData();
      setNotice(await downloadOrShareJson(data, 'success-squad-my-data.json'));
    } catch (e) {
      setNotice(errText(e, 'Data export failed.'));
    } finally { setExporting(false); }
  };
  return (
    <Screen title="Accessibility" subtitle="Make the app comfortable for your eyes and reading."
      onBack={nav.pop}>
      <Glass strong style={{ padding: 20, gap: 6 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>Font size</Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
          Applies to text across the whole app, instantly.
        </Text>
        <View style={[toolStyles.rowCenter, { marginVertical: 10 }]}>
          <SmallButton label="A−" disabled={settings.fontScale <= 0.9}
            onPress={() => setSettings({
              fontScale: scales[Math.max(0, scales.indexOf(settings.fontScale) - 1)] ?? 1,
            })} />
          <View style={{ flex: 1 }}>
            <AnimatedBar progress={(settings.fontScale - 0.9) / 0.4} color={t.mint} height={10} />
          </View>
          <SmallButton label="A+" disabled={settings.fontScale >= 1.3}
            onPress={() => setSettings({
              fontScale: scales[Math.min(scales.length - 1, scales.indexOf(settings.fontScale) + 1)] ?? 1,
            })} />
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>
            {Math.round(settings.fontScale * 100)}%
          </Text>
        </View>
        <View style={toolStyles.wrapRow}>
          {scales.map((s) => (
            <Chip key={s} label={`${Math.round(s * 100)}%`}
              active={settings.fontScale === s} onPress={() => setSettings({ fontScale: s })} />
          ))}
        </View>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.ink, lineHeight: 23, marginTop: 12 }}>
          Preview: The Success Squad helps every student read, practise and grow — one chapter at a time.
        </Text>
      </Glass>

      <SectionTitle>Reading comfort</SectionTitle>
      <Glass style={{ paddingHorizontal: 20, paddingVertical: 6 }}>
        {toggleRow('Dyslexia-friendly text',
          'Wider letter spacing, taller lines and a plain legible font everywhere.',
          settings.dyslexiaFriendly, (v) => setSettings({ dyslexiaFriendly: v }))}
        {toggleRow('High contrast',
          'Stronger text, borders and backgrounds across the app.',
          settings.highContrast, (v) => setSettings({ highContrast: v }))}
      </Glass>

      <SectionTitle>App lock PIN</SectionTitle>
      <Glass style={{ padding: 20, gap: 12 }}>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
          {pinHash
            ? 'PIN lock is ON. The app asks for your PIN when it starts and when you return to it. The PIN is stored hashed on this device only.'
            : 'Set a 4-digit PIN to lock the app on this device. It is stored hashed, never in plain text.'}
        </Text>
        {pinStage === 'idle' && (
          <View style={toolStyles.rowCenter}>
            <SmallButton label={pinHash ? 'Change PIN' : 'Set PIN'}
              onPress={() => setPinStage('set')} />
            {pinHash && (
              <SmallButton coral label="Remove PIN" onPress={() => setPinStage('remove')} />
            )}
          </View>
        )}
        {pinStage === 'set' && (
          <PinPad title="Choose a PIN" subtitle="Pick 4 digits you will remember."
            onComplete={(pin) => { setPendingPin(pin); setPinStage('confirm'); }} />
        )}
        {pinStage === 'confirm' && (
          <PinPad title="Confirm PIN" subtitle="Enter the same 4 digits again."
            onComplete={(pin) => {
              if (pin === pendingPin) {
                setPinHash(hashPin(pin));
                setNotice('PIN lock is on.');
              } else {
                setNotice('PINs did not match. Try again.');
              }
              setPendingPin(''); setPinStage('idle');
            }} />
        )}
        {pinStage === 'remove' && (
          <PinPad title="Enter current PIN" subtitle="Confirm it is you to remove the lock."
            onComplete={(pin) => {
              if (pinHash && hashPin(pin) === pinHash) {
                setPinHash(null);
                setNotice('PIN lock removed.');
              } else {
                setNotice('Wrong PIN — lock stays on.');
              }
              setPinStage('idle');
            }} />
        )}
      </Glass>

      <SectionTitle>Your data</SectionTitle>
      <Glass style={{ padding: 20, gap: 12 }}>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
          Download everything the server holds about your account as a JSON file.
        </Text>
        <PrimaryButton label={exporting ? 'Preparing…' : 'Export my data (JSON)'}
          loading={exporting} onPress={exportData} />
      </Glass>
      <Notice text={notice} tone={notice.includes('failed') || notice.includes('Wrong') || notice.includes('did not') ? 'error' : 'ok'} />
    </Screen>
  );
}

/* ---------------- Help / FAQ ---------------- */
export function HelpScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<number | null>(0);
  const data = useFetch(() => api.help(), []);
  const shown = (data.data ?? []).filter((item) => {
    const q = query.trim().toLowerCase();
    return !q || `${item.question} ${item.answer} ${item.category ?? ''}`.toLowerCase().includes(q);
  });
  return (
    <Screen title="Help & FAQ" subtitle="Quick answers about The Success Squad."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <Field label="Search help" value={query} onChangeText={setQuery}
        placeholder="e.g. password, live class, certificate…" returnKeyType="search" />
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && shown.length === 0 && (
        <EmptyState title="No answers match"
          body="Try a different search — or ask in the Doubt inbox and Sir will help." />
      )}
      <View style={{ gap: 12 }}>
        {shown.map((item, i) => (
          <Glass key={item.id ?? i} strong={open === i} style={{ padding: 18, gap: 8 }}>
            <Press onPress={() => setOpen(open === i ? null : i)} label={item.question}>
              <View style={toolStyles.rowCenter}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink, flex: 1, lineHeight: 21 }}>
                  {item.question}
                </Text>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 16, color: t.mint }}>
                  {open === i ? '−' : '+'}
                </Text>
              </View>
            </Press>
            {item.category ? (
              <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.coral }}>{item.category}</Text>
            ) : null}
            {open === i && (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
                {item.answer}
              </Text>
            )}
          </Glass>
        ))}
      </View>
      <View style={{ height: 16 }} />
      <PrimaryButton label="Still stuck? Ask a doubt"
        onPress={() => nav.push({ name: 'doubts' })} />
    </Screen>
  );
}
