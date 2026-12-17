import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated from 'react-native-reanimated';
import {
  ArrowLeftRight, Crown, Flag, RotateCcw, Undo2,
} from 'lucide-react-native';
import { useStore } from '../theme';
import { Glass, Press } from '../components';
import {
  PIECE_GLYPH, applyMove, capturedFromHistory, chooseEngineMove, gameStatus,
  inCheck, initialChessState, kingSquare, legalMoves, materialBalance, moveToSan,
  squareName,
  type ChessLevel, type ChessMove, type ChessState, type Color, type PieceType,
} from './chess';
import {
  ActionButton, FONT_BODY, FONT_MED, FONT_SEMI, GameShell, Segmented, StatPill,
  entering, popIn, useAnimationLevel, useMeasuredWidth, type GameProps,
} from './shared';

interface Record_ { wins: number; losses: number; draws: number }
const RECORD_KEY = 'games:chess:record';

export function ChessGame({ onExit, animationLevel }: GameProps) {
  const { t } = useStore();
  const level = useAnimationLevel(animationLevel);
  const [width, onLayout] = useMeasuredWidth();
  const boardSize = Math.min(width, 480);

  const [states, setStates] = useState<ChessState[]>(() => [initialChessState()]);
  const [moves, setMoves] = useState<ChessMove[]>([]);
  const [sans, setSans] = useState<string[]>([]);
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [flipped, setFlipped] = useState(false);
  const [difficulty, setDifficulty] = useState<ChessLevel>('club');
  const [selected, setSelected] = useState<number | null>(null);
  const [pendingPromo, setPendingPromo] = useState<ChessMove[] | null>(null);
  const [thinking, setThinking] = useState(false);
  const [resigned, setResigned] = useState(false);
  const [record, setRecord] = useState<Record_>({ wins: 0, losses: 0, draws: 0 });
  const recordedFor = useRef(-1);
  const gameId = useRef(0);

  const state = states[states.length - 1];
  const status = gameStatus(state);
  const over = resigned || status === 'checkmate' || status === 'stalemate' || status === 'draw';
  const orientation: Color = flipped ? (playerColor === 'w' ? 'b' : 'w') : playerColor;
  const lastMove = moves[moves.length - 1];

  useEffect(() => {
    AsyncStorage.getItem(RECORD_KEY)
      .then((raw) => { if (raw) setRecord(JSON.parse(raw) as Record_); })
      .catch(() => {});
  }, []);

  const playMove = useCallback((move: ChessMove, from: ChessState) => {
    setSans((prev) => [...prev, moveToSan(from, move)]);
    setMoves((prev) => [...prev, move]);
    setStates((prev) => [...prev, applyMove(from, move)]);
    setSelected(null);
    setPendingPromo(null);
  }, []);

  // Engine reply.
  useEffect(() => {
    if (over || state.turn === playerColor) return;
    setThinking(true);
    const id = setTimeout(() => {
      const move = chooseEngineMove(state, difficulty);
      setThinking(false);
      if (move) playMove(move, state);
    }, level === 'off' ? 60 : 420);
    return () => { clearTimeout(id); setThinking(false); };
  }, [state, playerColor, difficulty, over, playMove, level]);

  // Record result once per finished game.
  useEffect(() => {
    if (!over || recordedFor.current === gameId.current || moves.length === 0) return;
    recordedFor.current = gameId.current;
    setRecord((prev) => {
      const next = { ...prev };
      if (resigned) next.losses++;
      else if (status === 'checkmate') {
        if (state.turn === playerColor) next.losses++; else next.wins++;
      } else next.draws++;
      AsyncStorage.setItem(RECORD_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, [over, resigned, status, state.turn, playerColor, moves.length]);

  const newGame = (color: Color = playerColor) => {
    gameId.current++;
    setStates([initialChessState()]);
    setMoves([]);
    setSans([]);
    setSelected(null);
    setPendingPromo(null);
    setResigned(false);
    setPlayerColor(color);
    setFlipped(false);
  };

  const undo = () => {
    if (thinking || moves.length === 0) return;
    const plies = moves.length >= 2 && state.turn === playerColor ? 2 : 1;
    setStates((prev) => prev.slice(0, prev.length - plies));
    setMoves((prev) => prev.slice(0, prev.length - plies));
    setSans((prev) => prev.slice(0, prev.length - plies));
    setSelected(null);
    setResigned(false);
    recordedFor.current = -1;
  };

  const legalFromSelected = useMemo(
    () => (selected !== null ? legalMoves(state).filter((m) => m.from === selected) : []),
    [state, selected],
  );

  const onSquare = (index: number) => {
    if (over || thinking || state.turn !== playerColor) return;
    const piece = state.board[index];
    if (selected !== null) {
      const targets = legalFromSelected.filter((m) => m.to === index);
      if (targets.length > 1) { setPendingPromo(targets); return; }
      if (targets.length === 1) { playMove(targets[0], state); return; }
    }
    if (piece && piece.color === playerColor) setSelected(index === selected ? null : index);
    else setSelected(null);
  };

  const statusText = resigned
    ? 'You resigned. The engine takes this one.'
    : status === 'checkmate'
      ? state.turn === playerColor ? 'Checkmate — engine wins.' : 'Checkmate — you win.'
      : status === 'stalemate' ? 'Stalemate. Honours even.'
        : status === 'draw' ? 'Draw.'
          : thinking ? 'Engine is thinking…'
            : state.turn === playerColor
              ? status === 'check' ? 'Check — your move.' : 'Your move.'
              : 'Engine to move.';

  const balance = materialBalance(state);
  const playerAdvantage = Math.round((playerColor === 'w' ? balance : -balance) / 100);
  const capturedByPlayer = capturedFromHistory(moves, playerColor);
  const capturedByEngine = capturedFromHistory(moves, playerColor === 'w' ? 'b' : 'w');
  const checkSquare = inCheck(state, state.turn) ? kingSquare(state.board, state.turn) : -1;

  const displaySquares = useMemo(() => {
    const order: number[] = [];
    const ranks = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
    const files = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
    for (const r of ranks) for (const f of files) order.push(r * 8 + f);
    return order;
  }, [orientation]);

  const capturedRow = (pieces: PieceType[], color: Color, label: string) => (
    <View style={styles.capturedRow}>
      <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted, width: 58 }}>{label}</Text>
      <Text style={{
        fontSize: 19, letterSpacing: 1,
        color: color === 'w' ? '#EDF7F3' : '#0A1A1C',
        textShadowColor: color === 'w' ? 'rgba(0,0,0,0.65)' : 'rgba(237,247,243,0.55)',
        textShadowRadius: 2, textShadowOffset: { width: 0, height: 1 },
      }}>
        {pieces.map((p) => PIECE_GLYPH[p]).join('') || '—'}
      </Text>
    </View>
  );

  return (
    <GameShell
      title="Chess" subtitle="Full rules against an alpha-beta engine. Castling, en passant, promotion."
      onExit={onExit} level={level}
    >
      <View onLayout={onLayout} style={{ alignItems: 'center', gap: 14 }}>
        <View style={{ width: boardSize, gap: 14 }}>
          <Segmented
            level={level} value={difficulty}
            options={[
              { value: 'casual', label: 'Casual' },
              { value: 'club', label: 'Club' },
              { value: 'expert', label: 'Expert' },
            ]}
            onChange={setDifficulty}
          />

          <Animated.View entering={entering(level, 2)} style={styles.metaRow}>
            <StatPill icon={Crown} label="Record" value={`${record.wins}W · ${record.draws}D · ${record.losses}L`} />
            <StatPill
              label="Material"
              value={playerAdvantage === 0 ? 'Level' : playerAdvantage > 0 ? `+${playerAdvantage} you` : `+${-playerAdvantage} engine`}
              accent={playerAdvantage < 0}
            />
            {thinking && <ActivityIndicator color={t.mint} />}
          </Animated.View>

          <Animated.View entering={entering(level, 3)}>
            <Glass strong style={{ padding: 8, borderRadius: 22 }}>
              <View style={{ width: boardSize - 16, height: boardSize - 16, position: 'relative' }}>
                <View style={styles.board}>
                  {displaySquares.map((index) => {
                    const r = Math.floor(index / 8); const f = index % 8;
                    const light = (r + f) % 2 === 0;
                    const piece = state.board[index];
                    const isSelected = index === selected;
                    const isLast = lastMove && (index === lastMove.from || index === lastMove.to);
                    const target = legalFromSelected.find((m) => m.to === index);
                    const squareSize = (boardSize - 16) / 8;
                    return (
                      <Pressable
                        key={index}
                        accessibilityLabel={`${squareName(index)}${piece ? ` ${piece.color === 'w' ? 'white' : 'black'} ${piece.type}` : ''}`}
                        onPress={() => onSquare(index)}
                        style={{
                          width: squareSize, height: squareSize,
                          alignItems: 'center', justifyContent: 'center',
                          backgroundColor: index === checkSquare
                            ? 'rgba(255,122,107,0.55)'
                            : isSelected
                              ? 'rgba(46,230,176,0.45)'
                              : isLast
                                ? light ? 'rgba(140,216,255,0.38)' : 'rgba(140,216,255,0.30)'
                                : light ? 'rgba(196,255,235,0.16)' : 'rgba(6,32,36,0.55)',
                          borderWidth: StyleSheet.hairlineWidth,
                          borderColor: 'rgba(190,255,232,0.10)',
                        }}
                      >
                        {(f === (orientation === 'w' ? 0 : 7)) && (
                          <Text style={[styles.coord, { color: t.faint, top: 2, left: 3 }]}>
                            {8 - r}
                          </Text>
                        )}
                        {(r === (orientation === 'w' ? 7 : 0)) && (
                          <Text style={[styles.coord, { color: t.faint, bottom: 2, right: 3 }]}>
                            {'abcdefgh'[f]}
                          </Text>
                        )}
                        {target && !piece && (
                          <View style={{
                            width: squareSize * 0.26, height: squareSize * 0.26, borderRadius: 999,
                            backgroundColor: 'rgba(46,230,176,0.65)',
                          }} />
                        )}
                        {target && piece && (
                          <View style={{
                            position: 'absolute', width: squareSize * 0.92, height: squareSize * 0.92,
                            borderRadius: 999, borderWidth: 3, borderColor: 'rgba(255,122,107,0.8)',
                          }} />
                        )}
                        {piece && (
                          <Animated.Text
                            key={`${index}-${moves.length}-${piece.type}${piece.color}`}
                            entering={lastMove && index === lastMove.to ? popIn(level) : undefined}
                            style={{
                              fontSize: squareSize * 0.78, lineHeight: squareSize * 0.92,
                              color: piece.color === 'w' ? '#F4FBF8' : '#08181B',
                              textShadowColor: piece.color === 'w' ? 'rgba(0,0,0,0.7)' : 'rgba(237,247,243,0.6)',
                              textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
                            }}
                          >
                            {PIECE_GLYPH[piece.type]}
                          </Animated.Text>
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                {pendingPromo && (
                  <View style={styles.promoWrap}>
                    <Glass strong style={styles.promo}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>Promote to</Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        {pendingPromo.map((m) => (
                          <Press key={m.promotion} onPress={() => playMove(m, state)} label={`Promote to ${m.promotion}`}>
                            <View style={[styles.promoBtn, { borderColor: t.border, backgroundColor: t.chip }]}>
                              <Text style={{
                                fontSize: 34,
                                color: playerColor === 'w' ? '#F4FBF8' : '#08181B',
                                textShadowColor: playerColor === 'w' ? 'rgba(0,0,0,0.7)' : 'rgba(237,247,243,0.6)',
                                textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
                              }}>
                                {PIECE_GLYPH[m.promotion as PieceType]}
                              </Text>
                            </View>
                          </Press>
                        ))}
                      </View>
                    </Glass>
                  </View>
                )}
              </View>
            </Glass>
          </Animated.View>

          <Animated.View entering={entering(level, 4)}>
            <Glass style={{ padding: 14, gap: 6 }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 16, color: over ? t.coral : t.ink }}>
                {statusText}
              </Text>
              {capturedRow(capturedByPlayer, playerColor === 'w' ? 'b' : 'w', 'You took')}
              {capturedRow(capturedByEngine, playerColor, 'Engine took')}
              {sans.length > 0 && (
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 20 }}>
                    {sans.map((san, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${san}` : san)).join('  ')}
                  </Text>
                </ScrollView>
              )}
            </Glass>
          </Animated.View>

          <Animated.View entering={entering(level, 5)} style={styles.toolRow}>
            <ActionButton label="New game" icon={RotateCcw} primary onPress={() => newGame()} />
            <ActionButton label="Undo" icon={Undo2} onPress={undo} disabled={moves.length === 0 || thinking} />
            <ActionButton label="Flip" icon={ArrowLeftRight} onPress={() => setFlipped((v) => !v)} />
            <ActionButton
              label={playerColor === 'w' ? 'Play Black' : 'Play White'}
              onPress={() => newGame(playerColor === 'w' ? 'b' : 'w')}
            />
            {!over && (
              <ActionButton label="Resign" icon={Flag} coral primary onPress={() => setResigned(true)} />
            )}
          </Animated.View>
        </View>
      </View>
    </GameShell>
  );
}

const styles = StyleSheet.create({
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  board: { flexDirection: 'row', flexWrap: 'wrap' },
  coord: { position: 'absolute', fontFamily: FONT_MED, fontSize: 9 },
  capturedRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 26 },
  toolRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  promoWrap: {
    ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center',
    padding: 18, zIndex: 10,
  },
  promo: { padding: 18, alignItems: 'center', gap: 12 },
  promoBtn: {
    width: 58, height: 58, borderRadius: 16, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
});
