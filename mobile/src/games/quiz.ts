import { shuffled, type Rng } from './rng';

/** Quiz Battle logic — pure, no React. */

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  answerIndex: number;
  explanation?: string;
  subject?: string;
}

/** Shape returned by the app API (`Question` in ../api) — kept structural so
 *  this file stays dependency-free and node-testable. */
export interface ApiQuestionLike {
  id?: string;
  question_en: string;
  options_en: string[];
  answer_index: number;
  explanation_en?: string;
  subject?: string;
}

export function normalizeQuestion(raw: ApiQuestionLike, index: number): QuizQuestion | null {
  if (!raw || !raw.question_en || !Array.isArray(raw.options_en) || raw.options_en.length < 2) return null;
  const answerIndex = raw.answer_index;
  if (typeof answerIndex !== 'number' || answerIndex < 0 || answerIndex >= raw.options_en.length) return null;
  return {
    id: raw.id ?? `q-${index}`,
    question: raw.question_en,
    options: raw.options_en.slice(0, 4),
    answerIndex,
    explanation: raw.explanation_en,
    subject: raw.subject,
  };
}

/** Shuffle question order + each question's options (answer index remapped). */
export function prepareRound(questions: QuizQuestion[], count: number, rng: Rng = Math.random): QuizQuestion[] {
  return shuffled(questions, rng).slice(0, count).map((q) => {
    const order = shuffled(q.options.map((_, i) => i), rng);
    return {
      ...q,
      options: order.map((i) => q.options[i]),
      answerIndex: order.indexOf(q.answerIndex),
    };
  });
}

export interface ScoreInput {
  correct: boolean;
  /** ms left on the clock when answered (0 if timed out) */
  timeLeftMs: number;
  totalMs: number;
  /** consecutive correct answers BEFORE this one */
  streakBefore: number;
}

/** 100 base + up to 100 speed bonus + streak bonus (10/streak, cap 50). */
export function scoreAnswer({ correct, timeLeftMs, totalMs, streakBefore }: ScoreInput): number {
  if (!correct) return 0;
  const speed = totalMs > 0 ? Math.round(100 * Math.max(0, Math.min(1, timeLeftMs / totalMs))) : 0;
  const streakBonus = Math.min(50, Math.max(0, streakBefore) * 10);
  return 100 + speed + streakBonus;
}

/** Indices of two wrong options to hide for the 50:50 lifeline. */
export function fiftyFifty(q: QuizQuestion, rng: Rng = Math.random): number[] {
  const wrong = q.options.map((_, i) => i).filter((i) => i !== q.answerIndex);
  return shuffled(wrong, rng).slice(0, Math.min(2, wrong.length));
}

export type BotLevel = 'rookie' | 'pro' | 'ace';
export interface BotProfile {
  level: BotLevel;
  name: string;
  /** probability the bot knows the answer */
  skill: number;
  minDelayMs: number;
  maxDelayMs: number;
}

export const BOT_PROFILES: Record<BotLevel, BotProfile> = {
  rookie: { level: 'rookie', name: 'Rookie Bot', skill: 0.45, minDelayMs: 4500, maxDelayMs: 12000 },
  pro: { level: 'pro', name: 'Pro Bot', skill: 0.68, minDelayMs: 2800, maxDelayMs: 9000 },
  ace: { level: 'ace', name: 'Ace Bot', skill: 0.86, minDelayMs: 1600, maxDelayMs: 6500 },
};

export interface BotAnswer {
  choiceIndex: number;
  correct: boolean;
  delayMs: number;
}

/**
 * Bot answers after a latency drawn from its profile; knows the answer with
 * probability `skill`, otherwise guesses among the wrong options (so its
 * accuracy really is `skill`, not inflated by lucky guesses — a guessing bot
 * that sometimes lands right would make difficulty unpredictable).
 * Delay is clamped inside the question window.
 */
export function botAnswer(q: QuizQuestion, profile: BotProfile, totalMs: number, rng: Rng = Math.random): BotAnswer {
  const span = profile.maxDelayMs - profile.minDelayMs;
  const delayMs = Math.min(totalMs - 250, Math.round(profile.minDelayMs + rng() * span));
  const knows = rng() < profile.skill;
  if (knows) return { choiceIndex: q.answerIndex, correct: true, delayMs };
  const wrong = q.options.map((_, i) => i).filter((i) => i !== q.answerIndex);
  const choiceIndex = wrong[Math.floor(rng() * wrong.length)];
  return { choiceIndex, correct: false, delayMs };
}

/** Offline fallback set (real CBSE-style MCQs) used when no fetch prop is
 *  wired or the API is unreachable. Parent should wire /api/questions. */
export const FALLBACK_QUESTIONS: QuizQuestion[] = [
  { id: 'fb-1', subject: 'Mathematics', question: 'If x + 1/x = 5, what is x² + 1/x²?', options: ['23', '25', '27', '21'], answerIndex: 0, explanation: '(x + 1/x)² = x² + 1/x² + 2, so x² + 1/x² = 25 − 2 = 23.' },
  { id: 'fb-2', subject: 'Science', question: 'Which organelle is known as the powerhouse of the cell?', options: ['Ribosome', 'Mitochondria', 'Golgi body', 'Nucleus'], answerIndex: 1, explanation: 'Mitochondria release energy from food as ATP.' },
  { id: 'fb-3', subject: 'Mathematics', question: 'The HCF of 12 and 18 is:', options: ['2', '3', '6', '36'], answerIndex: 2 },
  { id: 'fb-4', subject: 'Science', question: 'A concave lens always forms an image that is:', options: ['Real, inverted and magnified', 'Virtual, erect and diminished', 'Real, erect and diminished', 'Virtual, inverted and magnified'], answerIndex: 1, explanation: 'A concave (diverging) lens always gives a virtual, erect, diminished image.' },
  { id: 'fb-5', subject: 'English', question: 'Choose the correctly punctuated sentence:', options: ['Its raining outside.', "It's raining outside.", 'Its raining, outside.', "It,s raining outside."], answerIndex: 1 },
  { id: 'fb-6', subject: 'Social Science', question: 'The Non-Cooperation Movement was withdrawn after which incident?', options: ['Jallianwala Bagh massacre', 'Chauri Chaura incident', 'Simon Commission protests', 'Dandi March'], answerIndex: 1, explanation: 'Gandhi withdrew the movement in 1922 after the Chauri Chaura violence.' },
  { id: 'fb-7', subject: 'Mathematics', question: 'If the angles of a triangle are in the ratio 2 : 3 : 4, the largest angle is:', options: ['60°', '80°', '90°', '100°'], answerIndex: 1, explanation: '2x + 3x + 4x = 180°, x = 20°, largest = 80°.' },
  { id: 'fb-8', subject: 'Science', question: 'Which of these is a chemical change?', options: ['Melting of ice', 'Burning of paper', 'Dissolving sugar in water', 'Cutting a log of wood'], answerIndex: 1 },
  { id: 'fb-9', subject: 'Mathematics', question: 'The value of sin²30° + cos²30° is:', options: ['1/2', '1', '√3/2', '2'], answerIndex: 1, explanation: 'sin²θ + cos²θ = 1 for every θ.' },
  { id: 'fb-10', subject: 'English', question: 'The synonym of "candid" is:', options: ['Frank', 'Secretive', 'Rude', 'Clever'], answerIndex: 0 },
  { id: 'fb-11', subject: 'Science', question: 'The SI unit of electric current is:', options: ['Volt', 'Ohm', 'Ampere', 'Watt'], answerIndex: 2 },
  { id: 'fb-12', subject: 'Social Science', question: 'Which river is known as the "Dakshin Ganga"?', options: ['Krishna', 'Godavari', 'Kaveri', 'Mahanadi'], answerIndex: 1 },
];
