import { shuffled, type Rng } from './rng';

/** Sudoku logic — pure, no React. Grid is 81 cells, row-major, 0 = empty. */
export type SudokuGrid = number[];
export type SudokuDifficulty = 'easy' | 'medium' | 'hard';

export const SUDOKU_REMOVALS: Record<SudokuDifficulty, number> = {
  easy: 36, medium: 46, hard: 54,
};

const rowOf = (i: number) => Math.floor(i / 9);
const colOf = (i: number) => i % 9;
const boxOf = (i: number) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

export function candidatesFor(grid: SudokuGrid, index: number): number[] {
  if (grid[index] !== 0) return [];
  const used = new Set<number>();
  for (let i = 0; i < 81; i++) {
    if (rowOf(i) === rowOf(index) || colOf(i) === colOf(index) || boxOf(i) === boxOf(index)) {
      if (grid[i] !== 0) used.add(grid[i]);
    }
  }
  const out: number[] = [];
  for (let v = 1; v <= 9; v++) if (!used.has(v)) out.push(v);
  return out;
}

/** True when placing `value` at `index` clashes with a peer cell. */
export function hasConflict(grid: SudokuGrid, index: number, value: number): boolean {
  if (value === 0) return false;
  for (let i = 0; i < 81; i++) {
    if (i === index || grid[i] !== value) continue;
    if (rowOf(i) === rowOf(index) || colOf(i) === colOf(index) || boxOf(i) === boxOf(index)) return true;
  }
  return false;
}

export function isCompleteValid(grid: SudokuGrid): boolean {
  if (grid.length !== 81 || grid.some((v) => v < 1 || v > 9)) return false;
  const unitOk = (cells: number[]) => new Set(cells).size === 9;
  for (let r = 0; r < 9; r++) if (!unitOk(grid.slice(r * 9, r * 9 + 9))) return false;
  for (let c = 0; c < 9; c++) if (!unitOk(Array.from({ length: 9 }, (_, r) => grid[r * 9 + c]))) return false;
  for (let b = 0; b < 9; b++) {
    const cells: number[] = [];
    const br = Math.floor(b / 3) * 3; const bc = (b % 3) * 3;
    for (let dr = 0; dr < 3; dr++) for (let dc = 0; dc < 3; dc++) cells.push(grid[(br + dr) * 9 + bc + dc]);
    if (!unitOk(cells)) return false;
  }
  return true;
}

/** Count solutions up to `limit` (MRV backtracking — fast enough for digging). */
export function countSolutions(grid: SudokuGrid, limit = 2): number {
  const g = [...grid];
  let count = 0;
  const search = (): boolean => {
    // Pick the empty cell with fewest candidates.
    let best = -1; let bestCands: number[] | null = null;
    for (let i = 0; i < 81; i++) {
      if (g[i] !== 0) continue;
      const cands = candidatesFor(g, i);
      if (cands.length === 0) return false;
      if (!bestCands || cands.length < bestCands.length) { best = i; bestCands = cands; if (cands.length === 1) break; }
    }
    if (best === -1) { count++; return count >= limit; }
    for (const v of bestCands as number[]) {
      g[best] = v;
      const stop = search();
      g[best] = 0;
      if (stop) return true;
    }
    return false;
  };
  search();
  return count;
}

export function solveSudoku(grid: SudokuGrid): SudokuGrid | null {
  const g = [...grid];
  const search = (): boolean => {
    let best = -1; let bestCands: number[] | null = null;
    for (let i = 0; i < 81; i++) {
      if (g[i] !== 0) continue;
      const cands = candidatesFor(g, i);
      if (cands.length === 0) return false;
      if (!bestCands || cands.length < bestCands.length) { best = i; bestCands = cands; if (cands.length === 1) break; }
    }
    if (best === -1) return true;
    for (const v of bestCands as number[]) {
      g[best] = v;
      if (search()) return true;
      g[best] = 0;
    }
    return false;
  };
  return search() ? g : null;
}

function generateComplete(rng: Rng): SudokuGrid {
  const g: SudokuGrid = new Array(81).fill(0);
  const fill = (pos: number): boolean => {
    if (pos === 81) return true;
    if (g[pos] !== 0) return fill(pos + 1);
    for (const v of shuffled([1, 2, 3, 4, 5, 6, 7, 8, 9], rng)) {
      if (!hasConflict(g, pos, v)) {
        g[pos] = v;
        if (fill(pos + 1)) return true;
        g[pos] = 0;
      }
    }
    return false;
  };
  fill(0);
  return g;
}

export interface SudokuPuzzle {
  puzzle: SudokuGrid;
  solution: SudokuGrid;
  givens: boolean[];
  difficulty: SudokuDifficulty;
}

/**
 * Generate a puzzle with a UNIQUE solution: dig holes in random order,
 * keeping a removal only while the puzzle still solves uniquely.
 */
export function generateSudoku(difficulty: SudokuDifficulty, rng: Rng = Math.random): SudokuPuzzle {
  const solution = generateComplete(rng);
  const puzzle = [...solution];
  const target = SUDOKU_REMOVALS[difficulty];
  let removed = 0;
  for (const index of shuffled(Array.from({ length: 81 }, (_, i) => i), rng)) {
    if (removed >= target) break;
    const backup = puzzle[index];
    puzzle[index] = 0;
    if (countSolutions(puzzle, 2) !== 1) puzzle[index] = backup;
    else removed++;
  }
  return { puzzle, solution, givens: puzzle.map((v) => v !== 0), difficulty };
}

/** Remaining count per digit (index 1..9) given current entries. */
export function remainingCounts(grid: SudokuGrid): number[] {
  const counts = new Array(10).fill(9);
  for (const v of grid) if (v >= 1 && v <= 9) counts[v]--;
  return counts;
}
