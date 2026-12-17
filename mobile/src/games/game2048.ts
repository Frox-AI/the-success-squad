import type { Rng } from './rng';

/** 2048 logic — pure, no React. Board is 16 cells, row-major, 0 = empty. */
export type Board2048 = number[];
export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Tile2048 {
  id: number;
  value: number;
  row: number;
  col: number;
  /** just spawned this move (scale-in) */
  spawned?: boolean;
  /** just doubled by a merge this move (pop) */
  merged?: boolean;
}

export const emptyBoard = (): Board2048 => new Array(16).fill(0);

export function spawnValue(rng: Rng = Math.random): number {
  return rng() < 0.9 ? 2 : 4;
}

export function spawnOnBoard(board: Board2048, rng: Rng = Math.random): { board: Board2048; index: number; value: number } | null {
  const empties = board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  if (empties.length === 0) return null;
  const index = empties[Math.floor(rng() * empties.length)];
  const value = spawnValue(rng);
  const next = [...board];
  next[index] = value;
  return { board: next, index, value };
}

/** Slide one line of 4 toward index 0, merging equal neighbours once. */
export function slideLine(line: number[]): { line: number[]; gained: number } {
  const tiles = line.filter((v) => v !== 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (i + 1 < tiles.length && tiles[i] === tiles[i + 1]) {
      out.push(tiles[i] * 2);
      gained += tiles[i] * 2;
      i++;
    } else out.push(tiles[i]);
  }
  while (out.length < 4) out.push(0);
  return { line: out, gained };
}

const LINES: Record<Direction, number[][]> = {
  left: [0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => r * 4 + c)),
  right: [0, 1, 2, 3].map((r) => [3, 2, 1, 0].map((c) => r * 4 + c)),
  up: [0, 1, 2, 3].map((c) => [0, 1, 2, 3].map((r) => r * 4 + c)),
  down: [0, 1, 2, 3].map((c) => [3, 2, 1, 0].map((r) => r * 4 + c)),
};

export function moveBoard(board: Board2048, dir: Direction): { board: Board2048; gained: number; moved: boolean } {
  const next = emptyBoard();
  let gained = 0;
  for (const lineIdx of LINES[dir]) {
    const { line, gained: g } = slideLine(lineIdx.map((i) => board[i]));
    gained += g;
    lineIdx.forEach((cell, k) => { next[cell] = line[k]; });
  }
  const moved = next.some((v, i) => v !== board[i]);
  return { board: next, gained, moved };
}

export function canMove(board: Board2048): boolean {
  if (board.some((v) => v === 0)) return true;
  return (['left', 'right', 'up', 'down'] as Direction[]).some((d) => moveBoard(board, d).moved);
}

export const maxTile = (board: Board2048): number => Math.max(0, ...board);
export const hasWon2048 = (board: Board2048): boolean => maxTile(board) >= 2048;

export function tilesToBoard(tiles: Tile2048[]): Board2048 {
  const board = emptyBoard();
  for (const t of tiles) board[t.row * 4 + t.col] = t.value;
  return board;
}

/**
 * Tile-identity move for animation: surviving tiles keep their id and get
 * new row/col (UI springs them there); merged tiles keep the front tile's
 * id with doubled value; a fresh tile spawns with `spawned: true`.
 * `nextId` is a counter the caller owns; returns the updated counter.
 */
export function moveTiles(
  tiles: Tile2048[],
  dir: Direction,
  nextId: number,
  rng: Rng = Math.random,
): { tiles: Tile2048[]; gained: number; moved: boolean; nextId: number } {
  const result: Tile2048[] = [];
  let gained = 0;
  let moved = false;

  for (const lineIdx of LINES[dir]) {
    const lineTiles = lineIdx
      .map((cell) => tiles.find((t) => t.row * 4 + t.col === cell))
      .filter((t): t is Tile2048 => !!t);
    let slot = 0;
    for (let i = 0; i < lineTiles.length; i++) {
      const cell = lineIdx[slot];
      const row = Math.floor(cell / 4); const col = cell % 4;
      const cur = lineTiles[i];
      const nxt = lineTiles[i + 1];
      if (nxt && nxt.value === cur.value) {
        result.push({ id: cur.id, value: cur.value * 2, row, col, merged: true });
        gained += cur.value * 2;
        moved = true;
        i++;
      } else {
        result.push({ id: cur.id, value: cur.value, row, col });
        if (cur.row !== row || cur.col !== col) moved = true;
      }
      slot++;
    }
  }

  if (!moved) return { tiles, gained: 0, moved: false, nextId };

  const board = tilesToBoard(result);
  const spawned = spawnOnBoard(board, rng);
  let id = nextId;
  if (spawned) {
    result.push({
      id: id++, value: spawned.value,
      row: Math.floor(spawned.index / 4), col: spawned.index % 4, spawned: true,
    });
  }
  return { tiles: result, gained, moved: true, nextId: id };
}

export function initialTiles(nextId: number, rng: Rng = Math.random): { tiles: Tile2048[]; nextId: number } {
  let tiles: Tile2048[] = [];
  let id = nextId;
  for (let n = 0; n < 2; n++) {
    const spawned = spawnOnBoard(tilesToBoard(tiles), rng);
    if (spawned) {
      tiles = [...tiles, {
        id: id++, value: spawned.value,
        row: Math.floor(spawned.index / 4), col: spawned.index % 4, spawned: true,
      }];
    }
  }
  return { tiles, nextId: id };
}
