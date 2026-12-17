import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text } from '../text';
import Animated, {
  Easing, useAnimatedStyle, useSharedValue, withTiming,
} from 'react-native-reanimated';
import {
  Bot, Check, Flame, Play, RotateCcw, Sparkles, Timer, Trophy, UserRound, X,
} from 'lucide-react-native';
import { useStore } from '../theme';
import { Glass, Press } from '../components';
import type { Question } from '../api';
import {
  BOT_PROFILES, FALLBACK_QUESTIONS, botAnswer, fiftyFifty, normalizeQuestion,
  prepareRound, scoreAnswer,
  type BotAnswer, type BotLevel, type QuizQuestion,
} from './quiz';
import {
  ActionButton, FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI, GameShell, Segmented,
  StatPill, entering, useAnimationLevel, useBest, type GameProps,
} from './shared';

export interface QuizBattleProps extends GameProps {
  /**
   * Parent wires this to the real API, e.g.
   *   fetchQuestions={() => api.questions({ class: profile.classLevel, per: 30 }).then(r => r.items)}
   * When absent (or the fetch fails / returns too few), an offline set is used.
   */
  fetchQuestions?: () => Promise<Question[]>;
  questionsPerRound?: number;
  secondsPerQuestion?: number;
}

type Phase = 'idle' | 'loading' | 'playing' | 'revealed' | 'done';

interface Battle {
  phase: Phase;
  questions: QuizQuestion[];
  index: number;
  playerScore: number;
  botScore: number;
  streak: number;
  botStreak: number;
  bestStreak: number;
  correct: number;
  lifelineUsed: boolean;
  hidden: number[];
  playerChoice: number | null;
  playerTimeLeftMs: number;
  botPlan: BotAnswer | null;
  botAnswered: boolean;
  lastPlayerPoints: number;
  lastBotPoints: number;
  usingFallback: boolean;
  timeLeftMs: number;
}

const initialBattle = (): Battle => ({
  phase: 'idle', questions: [], index: 0, playerScore: 0, botScore: 0,
  streak: 0, botStreak: 0, bestStreak: 0, correct: 0, lifelineUsed: false,
  hidden: [], playerChoice: null, playerTimeLeftMs: 0, botPlan: null,
  botAnswered: false, lastPlayerPoints: 0, lastBotPoints: 0,
  usingFallback: false, timeLeftMs: 0,
});

function ScoreBar({ score, max, color, level }: {
  score: number; max: number; color: string; level: 'full' | 'gentle' | 'off';
}) {
  const pct = max > 0 ? Math.max(4, (score / max) * 100) : 4;
  const width = useSharedValue(pct);
  useEffect(() => {
    width.value = level === 'off' ? pct : withTiming(pct, { duration: level === 'full' ? 550 : 300 });
  }, [pct, level, width]);
  const anim = useAnimatedStyle(() => ({ width: `${width.value}%` }));
  return (
    <View style={styles.barTrack}>
      <Animated.View style={[styles.barFill, { backgroundColor: color }, anim]} />
    </View>
  );
}

export function QuizBattle({
  onExit, animationLevel, fetchQuestions,
  questionsPerRound = 10, secondsPerQuestion = 15,
}: QuizBattleProps) {
  const { t } = useStore();
  const level = useAnimationLevel(animationLevel);
  const totalMs = secondsPerQuestion * 1000;
  const [botLevel, setBotLevel] = useState<BotLevel>('pro');
  const bot = BOT_PROFILES[botLevel];
  const { best, record } = useBest('games:quiz:best', (c, cur) => c > cur);

  const S = useRef<Battle>(initialBattle());
  const [, setTick] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const startedAt = useRef(0);
  const tick = useCallback(() => setTick((n) => n + 1), []);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  const clearTimers = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }, []);
  useEffect(() => clearTimers, [clearTimers]);

  const s = S.current;
  const question = s.questions[s.index];

  const reveal = useCallback(() => {
    const b = S.current;
    if (b.phase !== 'playing') return;
    const q = b.questions[b.index];
    const playerCorrect = b.playerChoice !== null && b.playerChoice === q.answerIndex;
    const botCorrect = !!b.botPlan?.correct;
    b.lastPlayerPoints = scoreAnswer({
      correct: playerCorrect, timeLeftMs: b.playerTimeLeftMs, totalMs, streakBefore: b.streak,
    });
    b.lastBotPoints = scoreAnswer({
      correct: botCorrect,
      timeLeftMs: b.botPlan ? totalMs - b.botPlan.delayMs : 0,
      totalMs, streakBefore: b.botStreak,
    });
    b.playerScore += b.lastPlayerPoints;
    b.botScore += b.lastBotPoints;
    b.streak = playerCorrect ? b.streak + 1 : 0;
    b.botStreak = botCorrect ? b.botStreak + 1 : 0;
    b.bestStreak = Math.max(b.bestStreak, b.streak);
    if (playerCorrect) b.correct++;
    b.botAnswered = true;
    b.phase = 'revealed';
    tick();
    later(() => {
      const next = S.current;
      if (next.index + 1 >= next.questions.length) {
        next.phase = 'done';
        record(next.playerScore);
        tick();
      } else {
        beginQuestion(next.index + 1);
      }
    }, level === 'off' ? 1600 : 2400);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [totalMs, tick, later, level, record]);

  const beginQuestion = useCallback((index: number) => {
    const b = S.current;
    b.index = index;
    b.hidden = [];
    b.playerChoice = null;
    b.playerTimeLeftMs = 0;
    b.botAnswered = false;
    b.lastPlayerPoints = 0;
    b.lastBotPoints = 0;
    b.timeLeftMs = totalMs;
    b.botPlan = botAnswer(b.questions[index], BOT_PROFILES[botLevel], totalMs);
    b.phase = 'playing';
    startedAt.current = Date.now();
    tick();
    later(() => {
      const cur = S.current;
      if (cur.phase !== 'playing' || cur.index !== index) return;
      cur.botAnswered = true;
      tick();
      if (cur.playerChoice !== null) later(reveal, 500);
    }, b.botPlan.delayMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botLevel, totalMs, tick, later, reveal]);

  // Countdown.
  useEffect(() => {
    if (s.phase !== 'playing') return;
    const id = setInterval(() => {
      const b = S.current;
      if (b.phase !== 'playing') return;
      b.timeLeftMs = Math.max(0, totalMs - (Date.now() - startedAt.current));
      if (b.timeLeftMs <= 0) {
        if (b.playerChoice === null) b.playerTimeLeftMs = 0;
        reveal();
      } else tick();
    }, 100);
    return () => clearInterval(id);
  }, [s.phase, s.index, totalMs, reveal, tick]);

  const start = async () => {
    clearTimers();
    S.current = { ...initialBattle(), phase: 'loading' };
    tick();
    let pool: QuizQuestion[] = [];
    let usingFallback = false;
    if (fetchQuestions) {
      try {
        const raw = await fetchQuestions();
        pool = raw
          .map((q, i) => normalizeQuestion(q, i))
          .filter((q): q is QuizQuestion => !!q && q.options.length >= 4);
      } catch { pool = []; }
    }
    if (pool.length < 4) { pool = FALLBACK_QUESTIONS; usingFallback = true; }
    const b = S.current;
    b.questions = prepareRound(pool, Math.min(questionsPerRound, pool.length));
    b.usingFallback = usingFallback;
    beginQuestion(0);
  };

  const answer = (choice: number) => {
    const b = S.current;
    if (b.phase !== 'playing' || b.playerChoice !== null || b.hidden.includes(choice)) return;
    b.playerChoice = choice;
    b.playerTimeLeftMs = Math.max(0, totalMs - (Date.now() - startedAt.current));
    tick();
    if (b.botAnswered) later(reveal, 500);
  };

  const useLifeline = () => {
    const b = S.current;
    if (b.phase !== 'playing' || b.lifelineUsed || b.playerChoice !== null) return;
    b.hidden = fiftyFifty(b.questions[b.index]);
    b.lifelineUsed = true;
    tick();
  };

  // Timer bar animation (reanimated, linear drain per question).
  const progress = useSharedValue(1);
  useEffect(() => {
    if (s.phase === 'playing') {
      progress.value = 1;
      progress.value = level === 'off'
        ? s.timeLeftMs / totalMs
        : withTiming(0, { duration: totalMs, easing: Easing.linear });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.phase, s.index, totalMs, level]);
  const timerAnim = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  const maxScore = Math.max(s.playerScore, s.botScore, 1);
  const secondsLeft = Math.ceil(s.timeLeftMs / 1000);

  const scoreHeader = (
    <Animated.View entering={entering(level, 1)}>
      <Glass strong style={{ padding: 16, gap: 12 }}>
        <View style={styles.versusRow}>
          <View style={styles.versusSide}>
            <UserRound size={18} color={t.mint} />
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>You</Text>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>{s.playerScore}</Text>
          </View>
          {s.streak >= 2 && (
            <View style={styles.streakPill}>
              <Flame size={15} color={t.coral} />
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.coral }}>{s.streak} streak</Text>
            </View>
          )}
          <View style={[styles.versusSide, { justifyContent: 'flex-end' }]}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>{s.botScore}</Text>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>{bot.name}</Text>
            <Bot size={18} color={t.coral} />
          </View>
        </View>
        <ScoreBar score={s.playerScore} max={maxScore} color={t.mint} level={level} />
        <ScoreBar score={s.botScore} max={maxScore} color={t.coral} level={level} />
      </Glass>
    </Animated.View>
  );

  return (
    <GameShell
      title="Quiz Battle" subtitle={`Race ${bot.name}. Faster answers score more.`}
      onExit={onExit} level={level}
    >
      <View style={{ gap: 14 }}>
        {s.phase === 'idle' && (
          <>
            <Segmented
              level={level} value={botLevel}
              options={[
                { value: 'rookie', label: 'Rookie Bot' },
                { value: 'pro', label: 'Pro Bot' },
                { value: 'ace', label: 'Ace Bot' },
              ]}
              onChange={setBotLevel}
            />
            <Animated.View entering={entering(level, 2)}>
              <Glass strong style={{ padding: 22, gap: 12 }}>
                <Bot size={34} color={t.coral} />
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 21, color: t.ink }}>
                  {questionsPerRound} questions · {secondsPerQuestion} seconds each
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
                  {bot.name} answers in roughly {Math.round(bot.minDelayMs / 1000)}–{Math.round(bot.maxDelayMs / 1000)} seconds
                  and knows about {Math.round(bot.skill * 100)}% of answers. Correct answers score 100,
                  plus up to 100 for speed and a streak bonus. One 50:50 lifeline per battle.
                </Text>
                {best !== null && (
                  <StatPill icon={Trophy} label="Your best score" value={String(best)} />
                )}
                <ActionButton label="Start battle" icon={Play} primary onPress={start} />
              </Glass>
            </Animated.View>
          </>
        )}

        {s.phase === 'loading' && (
          <Glass strong style={{ padding: 30, alignItems: 'center', gap: 12 }}>
            <ActivityIndicator color={t.mint} size="large" />
            <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: t.muted }}>Loading questions…</Text>
          </Glass>
        )}

        {(s.phase === 'playing' || s.phase === 'revealed') && question && (
          <>
            {scoreHeader}
            <Animated.View entering={entering(level, 2)} style={styles.metaRow}>
              <StatPill label="Question" value={`${s.index + 1} / ${s.questions.length}`} />
              <StatPill
                icon={Timer} label="Time"
                value={s.phase === 'playing' ? `${secondsLeft}s` : '—'}
                accent={s.phase === 'playing' && secondsLeft <= 5}
              />
              <StatPill
                icon={Bot} label={bot.name}
                value={s.botAnswered ? 'Locked in' : 'Thinking…'}
              />
            </Animated.View>

            <View style={[styles.timerTrack, { backgroundColor: t.chip }]}>
              <Animated.View style={[
                styles.timerFill,
                { backgroundColor: secondsLeft <= 5 && s.phase === 'playing' ? t.coral : t.mint },
                timerAnim,
              ]} />
            </View>

            <Animated.View key={s.index} entering={entering(level, 0)}>
              <Glass strong style={{ padding: 20, gap: 14 }}>
                {question.subject ? (
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: t.ice, letterSpacing: 1 }}>
                    {question.subject.toUpperCase()}
                  </Text>
                ) : null}
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 18, color: t.ink, lineHeight: 26 }}>
                  {question.question}
                </Text>
                <View style={{ gap: 9 }}>
                  {question.options.map((opt, i) => {
                    const hidden = s.hidden.includes(i);
                    const revealed = s.phase === 'revealed';
                    const isCorrect = i === question.answerIndex;
                    const isPlayer = i === s.playerChoice;
                    const isBot = s.botAnswered && s.botPlan?.choiceIndex === i;
                    const bg = revealed && isCorrect
                      ? 'rgba(46,230,176,0.22)'
                      : revealed && isPlayer && !isCorrect
                        ? 'rgba(255,122,107,0.22)'
                        : isPlayer ? 'rgba(140,216,255,0.20)' : t.chip;
                    const border = revealed && isCorrect ? t.mint
                      : revealed && isPlayer && !isCorrect ? t.coral
                        : isPlayer ? t.ice : t.border;
                    return (
                      <Press
                        key={i} label={`Option ${'ABCD'[i]}: ${opt}`}
                        onPress={() => answer(i)}
                        disabled={hidden || s.phase !== 'playing' || s.playerChoice !== null}
                      >
                        <View style={[styles.option, {
                          backgroundColor: bg, borderColor: border,
                          opacity: hidden ? 0.28 : 1,
                        }]}>
                          <View style={[styles.letter, { borderColor: t.border }]}>
                            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.muted }}>{'ABCD'[i]}</Text>
                          </View>
                          <Text style={{
                            flex: 1, fontFamily: FONT_MED, fontSize: 15, color: t.ink, lineHeight: 21,
                            textDecorationLine: hidden ? 'line-through' : 'none',
                          }}>{opt}</Text>
                          {revealed && isCorrect && <Check size={19} color={t.mint} />}
                          {revealed && isPlayer && !isCorrect && <X size={19} color={t.coral} />}
                          {isBot && revealed && (
                            <View style={styles.botTag}>
                              <Bot size={13} color={t.coral} />
                              <Text style={{ fontFamily: FONT_SEMI, fontSize: 11, color: t.coral }}>Bot</Text>
                            </View>
                          )}
                        </View>
                      </Press>
                    );
                  })}
                </View>

                {s.phase === 'playing' && (
                  <ActionButton
                    label={s.lifelineUsed ? '50:50 used' : 'Use 50:50'}
                    icon={Sparkles} onPress={useLifeline}
                    disabled={s.lifelineUsed || s.playerChoice !== null}
                  />
                )}

                {s.phase === 'revealed' && (
                  <View style={{ gap: 6 }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
                      {s.playerChoice === null
                        ? 'Time up — no answer.'
                        : s.playerChoice === question.answerIndex
                          ? `Correct. +${s.lastPlayerPoints} points.`
                          : `Not quite. ${bot.name} scored +${s.lastBotPoints}.`}
                      {s.playerChoice === question.answerIndex && s.lastBotPoints > 0
                        ? ` ${bot.name} +${s.lastBotPoints}.` : ''}
                    </Text>
                    {question.explanation ? (
                      <Text style={{ fontFamily: FONT_BODY, fontSize: 13.5, color: t.muted, lineHeight: 20 }}>
                        {question.explanation}
                      </Text>
                    ) : null}
                  </View>
                )}
              </Glass>
            </Animated.View>
            {s.usingFallback && (
              <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.faint, textAlign: 'center' }}>
                Playing the offline question set.
              </Text>
            )}
          </>
        )}

        {s.phase === 'done' && (
          <>
            {scoreHeader}
            <Animated.View entering={entering(level, 2)}>
              <Glass strong style={{ padding: 26, alignItems: 'center', gap: 10 }}>
                <Trophy size={44} color={s.playerScore >= s.botScore ? t.mint : t.coral} />
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 28, color: t.ink, textAlign: 'center' }}>
                  {s.playerScore > s.botScore ? 'You win the battle'
                    : s.playerScore === s.botScore ? 'Dead heat' : `${bot.name} takes it`}
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.muted, textAlign: 'center', lineHeight: 22 }}>
                  {s.playerScore} – {s.botScore} · {s.correct}/{s.questions.length} correct
                  {' · '}best streak {s.bestStreak}
                  {best !== null && s.playerScore >= best ? ' · new personal best' : ''}
                </Text>
                <View style={{ alignSelf: 'stretch', marginTop: 6 }}>
                  <ActionButton label="Battle again" icon={RotateCcw} primary onPress={start} />
                </View>
                <ActionButton
                  label="Change opponent"
                  onPress={() => { clearTimers(); S.current = initialBattle(); tick(); }}
                />
              </Glass>
            </Animated.View>
          </>
        )}
      </View>
    </GameShell>
  );
}

const styles = StyleSheet.create({
  versusRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  versusSide: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  streakPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999,
    backgroundColor: 'rgba(255,122,107,0.14)',
  },
  barTrack: { height: 8, borderRadius: 999, backgroundColor: 'rgba(196,255,235,0.10)', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  timerTrack: { height: 6, borderRadius: 999, overflow: 'hidden' },
  timerFill: { height: '100%', borderRadius: 999 },
  option: {
    minHeight: 54, borderRadius: 16, borderWidth: 1, paddingHorizontal: 14,
    flexDirection: 'row', alignItems: 'center', gap: 12,
  },
  letter: {
    width: 30, height: 30, borderRadius: 10, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  botTag: { flexDirection: 'row', alignItems: 'center', gap: 3 },
});
