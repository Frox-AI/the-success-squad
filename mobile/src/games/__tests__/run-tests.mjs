/**
 * Node-runnable tests for the pure game logic.
 * Run:  node src/games/__tests__/run-tests.mjs   (from mobile/)
 * Compiles the .ts logic files to a temp dir with the project's tsc,
 * then runs assertions against the compiled output. Exits non-zero on failure.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const gamesDir = resolve(here, '..');
const mobileDir = resolve(gamesDir, '..', '..');
const outDir = mkdtempSync(join(tmpdir(), 'games-logic-'));

execFileSync(join(mobileDir, 'node_modules', '.bin', 'tsc'), [
  join(gamesDir, 'rng.ts'), join(gamesDir, 'sudoku.ts'), join(gamesDir, 'chess.ts'),
  join(gamesDir, 'game2048.ts'), join(gamesDir, 'quiz.ts'),
  '--outDir', outDir, '--module', 'commonjs', '--target', 'es2020',
  '--moduleResolution', 'node', '--strict', '--skipLibCheck',
], { stdio: 'inherit' });

const load = (name) => import(pathToFileURL(join(outDir, name)).href);
const rng = await load('rng.js');
const sudoku = await load('sudoku.js');
const chess = await load('chess.js');
const g2048 = await load('game2048.js');
const quiz = await load('quiz.js');

let passed = 0; let failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  PASS ${name}`); }
  else { failed++; console.log(`  FAIL ${name} ${detail}`); }
}
function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected),
    `(got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`);
}

/* ---------- Sudoku ---------- */
console.log('Sudoku');
for (const diff of ['easy', 'medium', 'hard']) {
  const t0 = Date.now();
  const { puzzle, solution, givens } = sudoku.generateSudoku(diff, rng.mulberry32(42));
  const ms = Date.now() - t0;
  check(`${diff}: solution is complete & valid`, sudoku.isCompleteValid(solution));
  check(`${diff}: givens are a subset of solution`,
    puzzle.every((v, i) => v === 0 || v === solution[i]));
  check(`${diff}: givens flags match puzzle`,
    givens.every((g, i) => g === (puzzle[i] !== 0)));
  const empties = puzzle.filter((v) => v === 0).length;
  check(`${diff}: dug holes (${empties} empty, target ${sudoku.SUDOKU_REMOVALS[diff]})`,
    empties >= sudoku.SUDOKU_REMOVALS[diff] - 6 && empties <= sudoku.SUDOKU_REMOVALS[diff]);
  eq(`${diff}: unique solution`, sudoku.countSolutions(puzzle, 2), 1);
  eq(`${diff}: solver recovers solution`, sudoku.solveSudoku(puzzle), solution);
  console.log(`       generated in ${ms}ms, ${81 - empties} givens`);
}
check('conflict detection', sudoku.hasConflict(
  (() => { const g = new Array(81).fill(0); g[0] = 5; return g; })(), 8, 5) === true
  && sudoku.hasConflict(new Array(81).fill(0), 8, 5) === false);

/* ---------- Chess ---------- */
console.log('Chess');
{
  const start = chess.initialChessState();
  eq('legal moves from start = 20', chess.legalMoves(start).length, 20);
  eq('status at start', chess.gameStatus(start), 'playing');
  eq('material balance at start', chess.materialBalance(start), 0);

  // Fool's mate: 1. f3 e5 2. g4 Qh4#
  let s = start;
  const sans = [];
  for (const uci of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) {
    const m = chess.moveFromUci(s, uci);
    check(`fool's mate move ${uci} is legal`, !!m);
    sans.push(chess.moveToSan(s, m));
    s = chess.applyMove(s, m);
  }
  eq("fool's mate SAN", sans, ['f3', 'e5', 'g4', 'Qh4#']);
  eq("fool's mate is checkmate", chess.gameStatus(s), 'checkmate');
  check('white king in check at mate', chess.inCheck(s, 'w'));

  // Castling: clear the kingside, castle, rook lands on f1.
  let c = start;
  for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']) {
    c = chess.applyMove(c, chess.moveFromUci(c, uci));
  }
  const castle = chess.moveFromUci(c, 'e1g1');
  check('kingside castling available', !!castle && castle.castle === 'K');
  eq('castling SAN', chess.moveToSan(c, castle), 'O-O');
  const castled = chess.applyMove(c, castle);
  check('king on g1, rook on f1 after O-O',
    castled.board[chess.parseSquare('g1')]?.type === 'k'
    && castled.board[chess.parseSquare('f1')]?.type === 'r');

  // En passant: 1. e4 a6 2. e5 d5 3. exd6 e.p.
  let e = start;
  for (const uci of ['e2e4', 'a7a6', 'e4e5', 'd7d5']) e = chess.applyMove(e, chess.moveFromUci(e, uci));
  const ep = chess.moveFromUci(e, 'e5d6');
  check('en passant capture available', !!ep && ep.enPassant === true);
  const afterEp = chess.applyMove(e, ep);
  check('en passant removes captured pawn',
    afterEp.board[chess.parseSquare('d5')] === null
    && afterEp.board[chess.parseSquare('d6')]?.type === 'p');

  // Promotion: pawn on a7 promotes (all 4 pieces offered).
  const promoState = {
    board: (() => {
      const b = new Array(64).fill(null);
      b[chess.parseSquare('a7')] = { type: 'p', color: 'w' };
      b[chess.parseSquare('e1')] = { type: 'k', color: 'w' };
      b[chess.parseSquare('e8')] = { type: 'k', color: 'b' };
      return b;
    })(),
    turn: 'w', castling: { K: false, Q: false, k: false, q: false },
    enPassant: null, halfmove: 0, fullmove: 1,
  };
  const promos = chess.legalMoves(promoState).filter((m) => m.promotion);
  eq('four promotion choices', promos.map((m) => m.promotion).sort(), ['b', 'n', 'q', 'r']);

  // Stalemate: black king a8, white Qb6, white Ka1, black to move.
  const stale = {
    board: (() => {
      const b = new Array(64).fill(null);
      b[chess.parseSquare('a8')] = { type: 'k', color: 'b' };
      b[chess.parseSquare('b6')] = { type: 'q', color: 'w' };
      b[chess.parseSquare('a1')] = { type: 'k', color: 'w' };
      return b;
    })(),
    turn: 'b', castling: { K: false, Q: false, k: false, q: false },
    enPassant: null, halfmove: 0, fullmove: 1,
  };
  eq('stalemate detected', chess.gameStatus(stale), 'stalemate');

  // Engine: finds mate in 1 (Qh4# position, black to move after g4).
  let m1 = start;
  for (const uci of ['f2f3', 'e7e5', 'g2g4']) m1 = chess.applyMove(m1, chess.moveFromUci(m1, uci));
  const t0 = Date.now();
  const best = chess.findBestMove(m1, 3, rng.mulberry32(7));
  const ms = Date.now() - t0;
  eq('engine (depth 3) finds Qh4#', chess.moveToSan(m1, best), 'Qh4#');
  console.log(`       depth-3 search took ${ms}ms`);

  // Engine grabs a free queen.
  const freeQueen = {
    board: (() => {
      const b = new Array(64).fill(null);
      b[chess.parseSquare('e1')] = { type: 'k', color: 'w' };
      b[chess.parseSquare('e8')] = { type: 'k', color: 'b' };
      b[chess.parseSquare('d1')] = { type: 'r', color: 'w' };
      b[chess.parseSquare('d5')] = { type: 'q', color: 'b' };
      return b;
    })(),
    turn: 'w', castling: { K: false, Q: false, k: false, q: false },
    enPassant: null, halfmove: 0, fullmove: 1,
  };
  const grab = chess.findBestMove(freeQueen, 2, rng.mulberry32(3));
  eq('engine captures free queen', chess.moveToSan(freeQueen, grab), 'Rxd5');

  // Depth-3 from a middlegame position: timing sanity.
  let mid = start;
  for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6', 'e1g1', 'f8e7']) {
    mid = chess.applyMove(mid, chess.moveFromUci(mid, uci));
  }
  const t1 = Date.now();
  const midMove = chess.chooseEngineMove(mid, 'expert', rng.mulberry32(11));
  console.log(`       expert move from Ruy Lopez: ${chess.moveToSan(mid, midMove)} in ${Date.now() - t1}ms`);
  check('expert returns a legal move', chess.legalMoves(mid).some(
    (m) => m.from === midMove.from && m.to === midMove.to));
}

/* ---------- 2048 ---------- */
console.log('2048');
{
  eq('slide [2,2,2,2] -> [4,4,0,0] +8', g2048.slideLine([2, 2, 2, 2]), { line: [4, 4, 0, 0], gained: 8 });
  eq('slide [2,2,4,0] -> [4,4,0,0] +4 (no chain merge)', g2048.slideLine([2, 2, 4, 0]), { line: [4, 4, 0, 0], gained: 4 });
  eq('slide [4,4,8,8] -> [8,16,0,0] +24', g2048.slideLine([4, 4, 8, 8]), { line: [8, 16, 0, 0], gained: 24 });
  eq('slide [0,0,2,2] -> [4,0,0,0]', g2048.slideLine([0, 0, 2, 2]).line, [4, 0, 0, 0]);
  eq('slide [2,4,8,16] unchanged', g2048.slideLine([2, 4, 8, 16]), { line: [2, 4, 8, 16], gained: 0 });

  const board = [2, 2, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0];
  const left = g2048.moveBoard(board, 'left');
  eq('move left merges row', left.board.slice(0, 4), [4, 0, 0, 0]);
  eq('move left gained', left.gained, 4);
  const up = g2048.moveBoard(board, 'up');
  eq('move up merges column [2,0,4,4]->[2,8,0,0]', [up.board[0], up.board[4], up.board[8], up.board[12]], [2, 8, 0, 0]);
  const right = g2048.moveBoard([2, 4, 8, 16, ...new Array(12).fill(0)], 'right');
  check('no-op move reports moved=false', right.moved === false && right.gained === 0);

  const full = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
  check('checkerboard full board: game over', g2048.canMove(full) === false);
  check('board with empty cell can move', g2048.canMove(board) === true);
  check('win detection', g2048.hasWon2048([2048, ...new Array(15).fill(0)]) === true);

  // Tile-identity move keeps ids, spawns one tile.
  const tiles = [
    { id: 1, value: 2, row: 0, col: 0 }, { id: 2, value: 2, row: 0, col: 3 },
  ];
  const res = g2048.moveTiles(tiles, 'left', 3, rng.mulberry32(5));
  const merged = res.tiles.find((t) => t.value === 4);
  check('moveTiles merges into surviving id at col 0',
    !!merged && merged.id === 1 && merged.col === 0 && merged.merged === true);
  eq('moveTiles spawns exactly one new tile', res.tiles.length, 2);
  check('spawned tile flagged', res.tiles.some((t) => t.spawned));
}

/* ---------- Quiz ---------- */
console.log('Quiz Battle');
{
  eq('correct fast answer, no streak = 200',
    quiz.scoreAnswer({ correct: true, timeLeftMs: 15000, totalMs: 15000, streakBefore: 0 }), 200);
  eq('correct at buzzer = 100',
    quiz.scoreAnswer({ correct: true, timeLeftMs: 0, totalMs: 15000, streakBefore: 0 }), 100);
  eq('streak bonus capped at 50',
    quiz.scoreAnswer({ correct: true, timeLeftMs: 0, totalMs: 15000, streakBefore: 99 }), 150);
  eq('wrong answer = 0',
    quiz.scoreAnswer({ correct: false, timeLeftMs: 15000, totalMs: 15000, streakBefore: 5 }), 0);

  const q = quiz.FALLBACK_QUESTIONS[0];
  const hidden = quiz.fiftyFifty(q, rng.mulberry32(9));
  check('50:50 hides exactly 2 wrong options',
    hidden.length === 2 && !hidden.includes(q.answerIndex));

  const round = quiz.prepareRound(quiz.FALLBACK_QUESTIONS, 10, rng.mulberry32(13));
  eq('round has 10 questions', round.length, 10);
  check('shuffled options keep correct answer text',
    round.every((rq) => {
      const orig = quiz.FALLBACK_QUESTIONS.find((o) => o.id === rq.id);
      return rq.options[rq.answerIndex] === orig.options[orig.answerIndex];
    }));

  // Bot accuracy tracks skill over many seeded trials.
  for (const level of ['rookie', 'pro', 'ace']) {
    const profile = quiz.BOT_PROFILES[level];
    const r = rng.mulberry32(1234);
    let correct = 0; const trials = 2000;
    for (let i = 0; i < trials; i++) {
      const a = quiz.botAnswer(q, profile, 15000, r);
      if (a.correct) correct++;
      if (a.delayMs >= 15000) { check(`${level} delay inside window`, false); break; }
    }
    const acc = correct / trials;
    check(`${level} bot accuracy ~${profile.skill} (got ${acc.toFixed(3)})`,
      Math.abs(acc - profile.skill) < 0.04);
  }

  const norm = quiz.normalizeQuestion(
    { id: 'x', question_en: 'Q?', options_en: ['a', 'b'], answer_index: 1, subject: 'Maths' }, 0);
  check('normalizeQuestion maps API shape',
    norm.question === 'Q?' && norm.answerIndex === 1 && norm.options.length === 2);
  eq('normalizeQuestion rejects bad answer index',
    quiz.normalizeQuestion({ question_en: 'Q?', options_en: ['a'], answer_index: 5 }, 0), null);
  check('fallback set has >=10 questions, all valid',
    quiz.FALLBACK_QUESTIONS.length >= 10
    && quiz.FALLBACK_QUESTIONS.every((fq) => fq.options.length === 4
      && fq.answerIndex >= 0 && fq.answerIndex < 4));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
