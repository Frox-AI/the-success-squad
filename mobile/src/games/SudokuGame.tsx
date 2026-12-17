import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../text';
import Animated from 'react-native-reanimated';
import {
  CircleAlert, Eraser, Lightbulb, Pause, Pencil, Play, RotateCcw, Timer, Trophy,
} from 'lucide-react-native';
import { useStore } from '../theme';
import { Glass, Press } from '../components';
import {
  generateSudoku, hasConflict, remainingCounts,
  type SudokuDifficulty, type SudokuPuzzle,
} from './sudoku';
import {
  ActionButton, FONT_DISPLAY, FONT_MED, FONT_SEMI, GameShell, OverlayPanel,
  Segmented, StatPill, entering, formatClock, useAnimationLevel, useBest,
  useMeasuredWidth, type GameProps,
} from './shared';

const MAX_MISTAKES = 3;
const MAX_HINTS = 3;

export function SudokuGame({ onExit, animationLevel }: GameProps) {
  const { t } = useStore();
  const level = useAnimationLevel(animationLevel);
  const [width, onLayout] = useMeasuredWidth();
  const boardSize = Math.min(width, 480);
  const cell = boardSize / 9;

  const [difficulty, setDifficulty] = useState<SudokuDifficulty>('easy');
  const [puzzle, setPuzzle] = useState<SudokuPuzzle>(() => generateSudoku('easy'));
  const [entries, setEntries] = useState<number[]>(() => [...puzzle.puzzle]);
  const [notes, setNotes] = useState<Record<number, number[]>>({});
  const [notesMode, setNotesMode] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [mistakes, setMistakes] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(MAX_HINTS);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [threeStrike, setThreeStrike] = useState(true);
  const [phase, setPhase] = useState<'playing' | 'won' | 'lost'>('playing');
  const wrongCells = useRef<Set<number>>(new Set());
  const [, forceTick] = useState(0);

  const { best, record } = useBest(`games:sudoku:best:${difficulty}`, (c, cur) => c < cur);
  const remaining = useMemo(() => remainingCounts(entries), [entries]);

  const newGame = useCallback((diff: SudokuDifficulty) => {
    const next = generateSudoku(diff);
    setPuzzle(next);
    setEntries([...next.puzzle]);
    setNotes({});
    setSelected(null);
    setMistakes(0);
    setHintsLeft(MAX_HINTS);
    setSeconds(0);
    setPaused(false);
    setPhase('playing');
    wrongCells.current = new Set();
  }, []);

  useEffect(() => {
    if (phase !== 'playing' || paused) return;
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [phase, paused]);

  const checkWin = useCallback((grid: number[]) => {
    if (grid.every((v, i) => v === puzzle.solution[i])) {
      setPhase('won');
      record(seconds);
    }
  }, [puzzle.solution, record, seconds]);

  const place = (value: number) => {
    if (selected === null || phase !== 'playing' || paused) return;
    if (puzzle.givens[selected]) return;
    if (notesMode && value !== 0) {
      setNotes((prev) => {
        const cur = prev[selected] ?? [];
        const next = cur.includes(value) ? cur.filter((n) => n !== value) : [...cur, value].sort();
        return { ...prev, [selected]: next };
      });
      return;
    }
    const grid = [...entries];
    grid[selected] = value;
    setEntries(grid);
    if (value !== 0) {
      setNotes((prev) => {
        const next = { ...prev };
        delete next[selected];
        // Clear this digit from peers' notes.
        const r = Math.floor(selected / 9); const c = selected % 9;
        for (let i = 0; i < 81; i++) {
          const sameUnit = Math.floor(i / 9) === r || i % 9 === c
            || (Math.floor(i / 27) === Math.floor(r / 3) && Math.floor((i % 9) / 3) === Math.floor(c / 3));
          if (sameUnit && next[i]) next[i] = next[i].filter((n) => n !== value);
        }
        return next;
      });
      if (value !== puzzle.solution[selected]) {
        wrongCells.current.add(selected);
        const m = mistakes + 1;
        setMistakes(m);
        if (threeStrike && m >= MAX_MISTAKES) setPhase('lost');
      } else {
        wrongCells.current.delete(selected);
        checkWin(grid);
      }
    } else {
      wrongCells.current.delete(selected);
    }
    forceTick((n) => n + 1);
  };

  const hint = () => {
    if (hintsLeft <= 0 || phase !== 'playing') return;
    const target = selected !== null && entries[selected] !== puzzle.solution[selected]
      ? selected
      : entries.findIndex((v, i) => v !== puzzle.solution[i]);
    if (target < 0) return;
    const grid = [...entries];
    grid[target] = puzzle.solution[target];
    setEntries(grid);
    setSelected(target);
    wrongCells.current.delete(target);
    setHintsLeft((h) => h - 1);
    checkWin(grid);
  };

  const selRow = selected !== null ? Math.floor(selected / 9) : -1;
  const selCol = selected !== null ? selected % 9 : -1;
  const selValue = selected !== null ? entries[selected] : 0;

  return (
    <GameShell
      title="Sudoku" subtitle="Unique-solution puzzles. Notes, hints, three strikes."
      onExit={onExit} level={level}
    >
      <View onLayout={onLayout} style={{ alignItems: 'center', gap: 14 }}>
        <View style={{ width: boardSize, gap: 14 }}>
          <Segmented
            level={level} value={difficulty}
            options={[
              { value: 'easy', label: 'Easy' },
              { value: 'medium', label: 'Medium' },
              { value: 'hard', label: 'Hard' },
            ]}
            onChange={(d) => { setDifficulty(d); newGame(d); }}
          />

          <Animated.View entering={entering(level, 2)} style={styles.metaRow}>
            <StatPill icon={Timer} label="Time" value={formatClock(seconds)} />
            <StatPill icon={CircleAlert} label="Mistakes" value={`${mistakes} / ${MAX_MISTAKES}`} accent={mistakes > 0} />
            <StatPill icon={Trophy} label="Best" value={best !== null ? formatClock(best) : '—'} />
          </Animated.View>

          <Animated.View entering={entering(level, 3)}>
            <Glass strong style={{ padding: 8, borderRadius: 22 }}>
              <View style={{ width: boardSize - 16, height: boardSize - 16, position: 'relative' }}>
                <View style={styles.board}>
                  {entries.map((value, i) => {
                    const r = Math.floor(i / 9); const c = i % 9;
                    const isSel = i === selected;
                    const peer = selected !== null && (r === selRow || c === selCol
                      || (Math.floor(r / 3) === Math.floor(selRow / 3) && Math.floor(c / 3) === Math.floor(selCol / 3)));
                    const sameValue = selValue !== 0 && value === selValue && !isSel;
                    const wrong = wrongCells.current.has(i)
                      || (value !== 0 && hasConflict(entries, i, value) && !puzzle.givens[i]);
                    const cellSize = (boardSize - 16) / 9;
                    return (
                      <Pressable
                        key={i}
                        accessibilityLabel={`Row ${r + 1} column ${c + 1}${value ? `, ${value}` : ', empty'}`}
                        onPress={() => setSelected(i)}
                        style={{
                          width: cellSize, height: cellSize,
                          alignItems: 'center', justifyContent: 'center',
                          backgroundColor: isSel
                            ? 'rgba(46,230,176,0.28)'
                            : sameValue
                              ? 'rgba(140,216,255,0.20)'
                              : peer
                                ? 'rgba(196,255,235,0.06)'
                                : 'transparent',
                          borderRightWidth: c === 8 ? 0 : c % 3 === 2 ? 1.5 : StyleSheet.hairlineWidth,
                          borderBottomWidth: r === 8 ? 0 : r % 3 === 2 ? 1.5 : StyleSheet.hairlineWidth,
                          borderColor: t.border,
                        }}
                      >
                        {paused ? null : value !== 0 ? (
                          <Text style={{
                            fontFamily: puzzle.givens[i] ? FONT_SEMI : FONT_MED,
                            fontSize: cellSize * 0.52,
                            color: wrong ? t.coral : puzzle.givens[i] ? t.ink : t.mint,
                          }}>{value}</Text>
                        ) : notes[i]?.length ? (
                          <View style={styles.notesGrid}>
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                              <Text key={n} style={{
                                width: cellSize / 3.4, textAlign: 'center',
                                fontFamily: FONT_MED, fontSize: cellSize * 0.22, color: t.faint,
                              }}>{notes[i].includes(n) ? n : ' '}</Text>
                            ))}
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>

                {paused && phase === 'playing' && (
                  <OverlayPanel icon={Pause} title="Paused" body="The clock is stopped and the board is hidden." level={level}>
                    <ActionButton label="Resume" icon={Play} primary onPress={() => setPaused(false)} />
                  </OverlayPanel>
                )}
                {phase === 'won' && (
                  <OverlayPanel
                    icon={Trophy} title="Solved"
                    body={`${difficulty[0].toUpperCase()}${difficulty.slice(1)} finished in ${formatClock(seconds)} with ${mistakes} mistake${mistakes === 1 ? '' : 's'}.${best !== null && seconds <= best ? ' New best time.' : ''}`}
                    level={level}
                  >
                    <ActionButton label="New puzzle" icon={RotateCcw} primary onPress={() => newGame(difficulty)} />
                  </OverlayPanel>
                )}
                {phase === 'lost' && (
                  <OverlayPanel
                    icon={CircleAlert} title="Three strikes"
                    body="That is the third mistake. Start fresh, or keep going with the counter reset."
                    level={level}
                  >
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                      <ActionButton label="New puzzle" icon={RotateCcw} primary onPress={() => newGame(difficulty)} />
                      <ActionButton label="Keep going" onPress={() => { setMistakes(0); setPhase('playing'); }} />
                    </View>
                  </OverlayPanel>
                )}
              </View>
            </Glass>
          </Animated.View>

          <Animated.View entering={entering(level, 4)} style={styles.toolRow}>
            <ActionButton
              label={notesMode ? 'Notes on' : 'Notes'} icon={Pencil}
              primary={notesMode} onPress={() => setNotesMode((v) => !v)}
            />
            <ActionButton label="Erase" icon={Eraser} onPress={() => place(0)} />
            <ActionButton label={`Hint (${hintsLeft})`} icon={Lightbulb} onPress={hint} disabled={hintsLeft <= 0} />
            <ActionButton
              label={paused ? 'Resume' : 'Pause'} icon={paused ? Play : Pause}
              onPress={() => setPaused((v) => !v)}
            />
          </Animated.View>

          <Animated.View entering={entering(level, 5)} style={styles.pad}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
              const done = remaining[n] <= 0;
              return (
                <View key={n} style={{ flex: 1 }}>
                  <Press onPress={() => place(n)} label={`Place ${n}`} disabled={done && !notesMode}>
                    <Glass style={[styles.padKey, { height: Math.max(52, cell * 1.25) }]}>
                      <Text style={{
                        fontFamily: FONT_DISPLAY, fontSize: 22,
                        color: done ? t.faint : notesMode ? t.ice : t.ink,
                      }}>{n}</Text>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 10, color: t.faint }}>
                        {Math.max(0, remaining[n])} left
                      </Text>
                    </Glass>
                  </Press>
                </View>
              );
            })}
          </Animated.View>

          <Animated.View entering={entering(level, 6)} style={styles.toolRow}>
            <ActionButton label="New puzzle" icon={RotateCcw} onPress={() => newGame(difficulty)} />
            <ActionButton
              label={threeStrike ? '3-strike: on' : '3-strike: off'}
              primary={threeStrike} onPress={() => setThreeStrike((v) => !v)}
            />
          </Animated.View>
        </View>
      </View>
    </GameShell>
  );
}

const styles = StyleSheet.create({
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  board: { flexDirection: 'row', flexWrap: 'wrap' },
  notesGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  toolRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pad: { flexDirection: 'row', gap: 6 },
  padKey: { borderRadius: 14, alignItems: 'center', justifyContent: 'center', gap: 1 },
});
