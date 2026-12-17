import type { Rng } from './rng';

/**
 * Full chess logic — pure, no React.
 * Board: 64 squares, index 0 = a8, 7 = h8, 56 = a1, 63 = h1.
 * Legal moves include castling, en passant and promotion.
 * Engine: negamax alpha-beta with material + piece-square tables and
 * MVV-LVA move ordering.
 */
export type Color = 'w' | 'b';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export interface Piece { type: PieceType; color: Color }
export type Square = number;

export interface Castling { K: boolean; Q: boolean; k: boolean; q: boolean }
export interface ChessState {
  board: (Piece | null)[];
  turn: Color;
  castling: Castling;
  enPassant: Square | null; // square that can be captured onto
  halfmove: number;
  fullmove: number;
}

export interface ChessMove {
  from: Square;
  to: Square;
  piece: PieceType;
  captured?: PieceType;
  promotion?: PieceType;
  castle?: 'K' | 'Q' | 'k' | 'q';
  enPassant?: boolean;
  doublePush?: boolean;
}

export type GameStatus = 'playing' | 'check' | 'checkmate' | 'stalemate' | 'draw';
export type ChessLevel = 'casual' | 'club' | 'expert';

export const PIECE_GLYPH: Record<PieceType, string> = {
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};
export const PIECE_VALUE: Record<PieceType, number> = {
  p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000,
};

const opposite = (c: Color): Color => (c === 'w' ? 'b' : 'w');
const fileOf = (s: Square) => s % 8;
const rankOf = (s: Square) => Math.floor(s / 8); // 0 = rank 8
const onBoard = (f: number, r: number) => f >= 0 && f < 8 && r >= 0 && r < 8;
const sq = (f: number, r: number) => r * 8 + f;

export function squareName(s: Square): string {
  return 'abcdefgh'[fileOf(s)] + String(8 - rankOf(s));
}
export function parseSquare(name: string): Square {
  return sq('abcdefgh'.indexOf(name[0]), 8 - Number(name[1]));
}

export function initialChessState(): ChessState {
  const back: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  const board: (Piece | null)[] = new Array(64).fill(null);
  back.forEach((type, f) => {
    board[sq(f, 0)] = { type, color: 'b' };
    board[sq(f, 1)] = { type: 'p', color: 'b' };
    board[sq(f, 6)] = { type: 'p', color: 'w' };
    board[sq(f, 7)] = { type, color: 'w' };
  });
  return {
    board, turn: 'w',
    castling: { K: true, Q: true, k: true, q: true },
    enPassant: null, halfmove: 0, fullmove: 1,
  };
}

export function cloneState(s: ChessState): ChessState {
  return {
    board: [...s.board], turn: s.turn, castling: { ...s.castling },
    enPassant: s.enPassant, halfmove: s.halfmove, fullmove: s.fullmove,
  };
}

const KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function isSquareAttacked(board: (Piece | null)[], target: Square, by: Color): boolean {
  const tf = fileOf(target); const tr = rankOf(target);
  // Pawns: a white pawn attacks upward (rank index decreases), so an
  // attacking white pawn sits one rank below the target (tr + 1).
  const pawnRank = by === 'w' ? tr + 1 : tr - 1;
  for (const df of [-1, 1]) {
    if (onBoard(tf + df, pawnRank)) {
      const p = board[sq(tf + df, pawnRank)];
      if (p && p.color === by && p.type === 'p') return true;
    }
  }
  for (const [df, dr] of KNIGHT) {
    if (onBoard(tf + df, tr + dr)) {
      const p = board[sq(tf + df, tr + dr)];
      if (p && p.color === by && p.type === 'n') return true;
    }
  }
  for (const [df, dr] of KING) {
    if (onBoard(tf + df, tr + dr)) {
      const p = board[sq(tf + df, tr + dr)];
      if (p && p.color === by && p.type === 'k') return true;
    }
  }
  const scan = (dirs: number[][], types: PieceType[]) => {
    for (const [df, dr] of dirs) {
      let f = tf + df; let r = tr + dr;
      while (onBoard(f, r)) {
        const p = board[sq(f, r)];
        if (p) {
          if (p.color === by && types.includes(p.type)) return true;
          break;
        }
        f += df; r += dr;
      }
    }
    return false;
  };
  return scan(DIAG, ['b', 'q']) || scan(STRAIGHT, ['r', 'q']);
}

export function kingSquare(board: (Piece | null)[], color: Color): Square {
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.type === 'k' && p.color === color) return i;
  }
  return -1;
}

export function inCheck(state: ChessState, color: Color): boolean {
  const k = kingSquare(state.board, color);
  return k >= 0 && isSquareAttacked(state.board, k, opposite(color));
}

function pseudoMoves(state: ChessState, color: Color): ChessMove[] {
  const { board } = state;
  const moves: ChessMove[] = [];
  const push = (from: Square, to: Square, piece: PieceType, extra: Partial<ChessMove> = {}) => {
    const target = board[to];
    moves.push({ from, to, piece, captured: target ? target.type : undefined, ...extra });
  };

  for (let from = 0; from < 64; from++) {
    const piece = board[from];
    if (!piece || piece.color !== color) continue;
    const f = fileOf(from); const r = rankOf(from);

    if (piece.type === 'p') {
      const dir = color === 'w' ? -1 : 1;
      const startRank = color === 'w' ? 6 : 1;
      const promoRank = color === 'w' ? 0 : 7;
      const addPawnMove = (to: Square, extra: Partial<ChessMove> = {}) => {
        if (rankOf(to) === promoRank) {
          (['q', 'r', 'b', 'n'] as PieceType[]).forEach((promotion) => push(from, to, 'p', { ...extra, promotion }));
        } else push(from, to, 'p', extra);
      };
      const one = sq(f, r + dir);
      if (onBoard(f, r + dir) && !board[one]) {
        addPawnMove(one);
        const two = sq(f, r + dir * 2);
        if (r === startRank && !board[two]) push(from, two, 'p', { doublePush: true });
      }
      for (const df of [-1, 1]) {
        if (!onBoard(f + df, r + dir)) continue;
        const to = sq(f + df, r + dir);
        const target = board[to];
        if (target && target.color !== color) addPawnMove(to);
        else if (!target && state.enPassant === to) {
          moves.push({ from, to, piece: 'p', captured: 'p', enPassant: true });
        }
      }
    } else if (piece.type === 'n' || piece.type === 'k') {
      for (const [df, dr] of piece.type === 'n' ? KNIGHT : KING) {
        if (!onBoard(f + df, r + dr)) continue;
        const to = sq(f + df, r + dr);
        const target = board[to];
        if (!target || target.color !== color) push(from, to, piece.type);
      }
      if (piece.type === 'k') addCastling(state, color, from, moves);
    } else {
      const dirs = piece.type === 'b' ? DIAG : piece.type === 'r' ? STRAIGHT : [...DIAG, ...STRAIGHT];
      for (const [df, dr] of dirs) {
        let nf = f + df; let nr = r + dr;
        while (onBoard(nf, nr)) {
          const to = sq(nf, nr);
          const target = board[to];
          if (!target) push(from, to, piece.type);
          else {
            if (target.color !== color) push(from, to, piece.type);
            break;
          }
          nf += df; nr += dr;
        }
      }
    }
  }
  return moves;
}

function addCastling(state: ChessState, color: Color, kingFrom: Square, moves: ChessMove[]) {
  const { board, castling } = state;
  const home = color === 'w' ? 7 : 0;
  if (kingFrom !== sq(4, home) || inCheck(state, color)) return;
  const enemy = opposite(color);
  const trySide = (right: boolean, rookFile: number, emptyFiles: number[], kingPath: number[], castle: ChessMove['castle']) => {
    if (!right) return;
    const rook = board[sq(rookFile, home)];
    if (!rook || rook.type !== 'r' || rook.color !== color) return;
    if (emptyFiles.some((f) => board[sq(f, home)])) return;
    if (kingPath.some((f) => isSquareAttacked(board, sq(f, home), enemy))) return;
    moves.push({ from: kingFrom, to: sq(kingPath[kingPath.length - 1], home), piece: 'k', castle });
  };
  if (color === 'w') {
    trySide(castling.K, 7, [5, 6], [5, 6], 'K');
    trySide(castling.Q, 0, [1, 2, 3], [3, 2], 'Q');
  } else {
    trySide(castling.k, 7, [5, 6], [5, 6], 'k');
    trySide(castling.q, 0, [1, 2, 3], [3, 2], 'q');
  }
}

export function applyMove(state: ChessState, move: ChessMove): ChessState {
  const next = cloneState(state);
  const piece = next.board[move.from];
  if (!piece) return next;
  next.board[move.from] = null;
  if (move.enPassant) {
    const capturedSq = sq(fileOf(move.to), rankOf(move.from));
    next.board[capturedSq] = null;
  }
  next.board[move.to] = move.promotion ? { type: move.promotion, color: piece.color } : piece;

  if (move.castle) {
    const home = piece.color === 'w' ? 7 : 0;
    const kingside = move.castle === 'K' || move.castle === 'k';
    const rookFrom = sq(kingside ? 7 : 0, home);
    const rookTo = sq(kingside ? 5 : 3, home);
    next.board[rookTo] = next.board[rookFrom];
    next.board[rookFrom] = null;
  }

  // Castling rights.
  if (piece.type === 'k') {
    if (piece.color === 'w') { next.castling.K = false; next.castling.Q = false; }
    else { next.castling.k = false; next.castling.q = false; }
  }
  const rookHomes: [Square, keyof Castling][] = [
    [sq(7, 7), 'K'], [sq(0, 7), 'Q'], [sq(7, 0), 'k'], [sq(0, 0), 'q'],
  ];
  for (const [homeSq, right] of rookHomes) {
    if (move.from === homeSq || move.to === homeSq) next.castling[right] = false;
  }

  next.enPassant = move.doublePush ? sq(fileOf(move.from), (rankOf(move.from) + rankOf(move.to)) / 2) : null;
  next.halfmove = piece.type === 'p' || move.captured ? 0 : state.halfmove + 1;
  if (state.turn === 'b') next.fullmove = state.fullmove + 1;
  next.turn = opposite(state.turn);
  return next;
}

export function legalMoves(state: ChessState, color: Color = state.turn): ChessMove[] {
  return pseudoMoves(state, color).filter((m) => !inCheck(applyMove(state, m), color));
}

export function legalMovesFrom(state: ChessState, from: Square): ChessMove[] {
  const piece = state.board[from];
  if (!piece || piece.color !== state.turn) return [];
  return legalMoves(state).filter((m) => m.from === from);
}

function insufficientMaterial(board: (Piece | null)[]): boolean {
  const rest = board.filter((p): p is Piece => !!p && p.type !== 'k');
  if (rest.length === 0) return true;
  if (rest.length === 1 && (rest[0].type === 'b' || rest[0].type === 'n')) return true;
  return false;
}

export function gameStatus(state: ChessState): GameStatus {
  const moves = legalMoves(state);
  const check = inCheck(state, state.turn);
  if (moves.length === 0) return check ? 'checkmate' : 'stalemate';
  if (state.halfmove >= 100 || insufficientMaterial(state.board)) return 'draw';
  return check ? 'check' : 'playing';
}

/** Standard algebraic notation for `move` played in `state` (before the move). */
export function moveToSan(state: ChessState, move: ChessMove): string {
  if (move.castle) {
    const base = move.castle === 'K' || move.castle === 'k' ? 'O-O' : 'O-O-O';
    return base + sanSuffix(state, move);
  }
  let san = '';
  if (move.piece === 'p') {
    if (move.captured) san += 'abcdefgh'[fileOf(move.from)] + 'x';
    san += squareName(move.to);
    if (move.promotion) san += '=' + move.promotion.toUpperCase();
  } else {
    san += move.piece.toUpperCase();
    const rivals = legalMoves(state).filter(
      (m) => m.piece === move.piece && m.to === move.to && m.from !== move.from,
    );
    if (rivals.length > 0) {
      const sameFile = rivals.some((m) => fileOf(m.from) === fileOf(move.from));
      const sameRank = rivals.some((m) => rankOf(m.from) === rankOf(move.from));
      if (!sameFile) san += 'abcdefgh'[fileOf(move.from)];
      else if (!sameRank) san += String(8 - rankOf(move.from));
      else san += squareName(move.from);
    }
    if (move.captured) san += 'x';
    san += squareName(move.to);
  }
  return san + sanSuffix(state, move);
}

function sanSuffix(state: ChessState, move: ChessMove): string {
  const next = applyMove(state, move);
  if (!inCheck(next, next.turn)) return '';
  return legalMoves(next).length === 0 ? '#' : '+';
}

/** Find a legal move by UCI-ish text, e.g. "e2e4", "e7e8q", "e1g1" (castle). */
export function moveFromUci(state: ChessState, uci: string): ChessMove | null {
  const from = parseSquare(uci.slice(0, 2));
  const to = parseSquare(uci.slice(2, 4));
  const promo = uci[4] as PieceType | undefined;
  return legalMoves(state).find(
    (m) => m.from === from && m.to === to && (promo ? m.promotion === promo : !m.promotion || m.promotion === 'q'),
  ) ?? null;
}

/** Pieces of `color` that have been captured, strongest first (from move history). */
export function capturedFromHistory(history: ChessMove[], byColor: Color): PieceType[] {
  // history alternates colours starting with White.
  const out: PieceType[] = [];
  history.forEach((m, i) => {
    const mover: Color = i % 2 === 0 ? 'w' : 'b';
    if (mover === byColor && m.captured) out.push(m.captured);
  });
  return out.sort((a, b) => PIECE_VALUE[b] - PIECE_VALUE[a]);
}

export function materialBalance(state: ChessState): number {
  let score = 0;
  for (const p of state.board) {
    if (!p || p.type === 'k') continue;
    score += (p.color === 'w' ? 1 : -1) * PIECE_VALUE[p.type];
  }
  return score; // centipawns, positive favours White
}

/* ---------------- Engine ---------------- */

// Piece-square tables from White's perspective, a8..h1 order (simplified
// classic tables). Black mirrors vertically.
const PST: Record<PieceType, number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

export function evaluate(state: ChessState): number {
  let score = 0;
  for (let i = 0; i < 64; i++) {
    const p = state.board[i];
    if (!p) continue;
    const pstIndex = p.color === 'w' ? i : sq(fileOf(i), 7 - rankOf(i));
    const value = PIECE_VALUE[p.type] + PST[p.type][pstIndex];
    score += p.color === 'w' ? value : -value;
  }
  return score;
}

function orderMoves(moves: ChessMove[]): ChessMove[] {
  return moves
    .map((m) => ({
      m,
      key: (m.captured ? 10 * PIECE_VALUE[m.captured] - PIECE_VALUE[m.piece] / 10 : 0)
        + (m.promotion ? PIECE_VALUE[m.promotion] : 0),
    }))
    .sort((a, b) => b.key - a.key)
    .map((x) => x.m);
}

const MATE = 1_000_000;

function negamax(state: ChessState, depth: number, alpha: number, beta: number, ply: number): number {
  if (depth === 0) return (state.turn === 'w' ? 1 : -1) * evaluate(state);
  const moves = orderMoves(legalMoves(state));
  if (moves.length === 0) {
    return inCheck(state, state.turn) ? -MATE + ply : 0;
  }
  if (state.halfmove >= 100 || insufficientMaterial(state.board)) return 0;
  let best = -Infinity;
  for (const move of moves) {
    const score = -negamax(applyMove(state, move), depth - 1, -beta, -alpha, ply + 1);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

export function findBestMove(state: ChessState, depth: number, rng: Rng = Math.random): ChessMove | null {
  const moves = orderMoves(legalMoves(state));
  if (moves.length === 0) return null;
  let bestScore = -Infinity;
  let best: ChessMove[] = [];
  let alpha = -Infinity;
  for (const move of moves) {
    const score = -negamax(applyMove(state, move), depth - 1, -Infinity, -alpha, 1);
    if (score > bestScore + 1e-9) { bestScore = score; best = [move]; }
    else if (Math.abs(score - bestScore) <= 1e-9) best.push(move);
    if (score > alpha) alpha = score;
  }
  return best[Math.floor(rng() * best.length)];
}

const LEVEL_CONFIG: Record<ChessLevel, { depth: number; blunderChance: number }> = {
  casual: { depth: 1, blunderChance: 0.35 },
  club: { depth: 2, blunderChance: 0.08 },
  expert: { depth: 3, blunderChance: 0 },
};

export function chooseEngineMove(state: ChessState, level: ChessLevel, rng: Rng = Math.random): ChessMove | null {
  const moves = legalMoves(state);
  if (moves.length === 0) return null;
  const cfg = LEVEL_CONFIG[level];
  if (rng() < cfg.blunderChance) {
    // A plausible-but-imperfect move: prefer captures/checks among random picks.
    const pool = moves.filter((m) => m.captured);
    const pickFrom = pool.length > 0 && rng() < 0.6 ? pool : moves;
    return pickFrom[Math.floor(rng() * pickFrom.length)];
  }
  return findBestMove(state, cfg.depth, rng);
}
