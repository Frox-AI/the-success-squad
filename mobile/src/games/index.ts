import type { ComponentType } from 'react';
import { Crown, Grid3x3, Layers, Swords, type LucideIcon } from 'lucide-react-native';
import { SudokuGame } from './SudokuGame';
import { ChessGame } from './ChessGame';
import { Game2048 } from './Game2048';
import { QuizBattle, type QuizBattleProps } from './QuizBattle';
import type { GameProps } from './shared';

export { SudokuGame, ChessGame, Game2048, QuizBattle };
export type { GameProps, AnimationLevel } from './shared';
export type { QuizBattleProps } from './QuizBattle';
export type { SudokuDifficulty } from './sudoku';
export type { ChessLevel } from './chess';
export type { BotLevel, QuizQuestion } from './quiz';

export interface GameCatalogEntry {
  id: 'sudoku' | 'chess' | '2048' | 'quiz-battle';
  title: string;
  tagline: string;
  icon: LucideIcon;
  component: ComponentType<GameProps & Partial<QuizBattleProps>>;
}

/** Parent: render a catalog card per entry; on press show `component`
 *  inside a Screen (it renders content only, with its own header/back
 *  when `onExit` is passed). QuizBattle additionally accepts
 *  `fetchQuestions` — wire it to api.questions(...) for real questions. */
export const GAME_CATALOG: GameCatalogEntry[] = [
  {
    id: 'sudoku', title: 'Sudoku', icon: Grid3x3, component: SudokuGame,
    tagline: 'Unique-solution puzzles · notes, hints, best times',
  },
  {
    id: 'chess', title: 'Chess', icon: Crown, component: ChessGame,
    tagline: 'Full rules vs an alpha-beta engine · 3 strengths',
  },
  {
    id: '2048', title: '2048', icon: Layers, component: Game2048,
    tagline: 'Slide and merge · swipe or arrow keys · undo',
  },
  {
    id: 'quiz-battle', title: 'Quiz Battle', icon: Swords, component: QuizBattle,
    tagline: 'Timed MCQ race against a bot · streaks, 50:50',
  },
];
