import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, StyleSheet, View } from 'react-native';
import { Text } from '../text';
import Animated, {
  useAnimatedStyle, useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import {
  ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Crown, RotateCcw, Trophy, Undo2,
} from 'lucide-react-native';
import { useStore, type Tokens } from '../theme';
import { Glass, Press } from '../components';
import {
  canMove, hasWon2048, initialTiles, maxTile, moveTiles, tilesToBoard,
  type Direction, type Tile2048,
} from './game2048';
import {
  ActionButton, FONT_DISPLAY_X, FONT_MED, GameShell, OverlayPanel, StatPill,
  entering, useAnimationLevel, useBest, useMeasuredWidth,
  type AnimationLevel, type GameProps,
} from './shared';

const GAP = 8;

function tileColors(value: number, t: Tokens): { bg: string; fg: string } {
  const scale: Record<number, { bg: string; fg: string }> = {
    2: { bg: 'rgba(196,255,235,0.10)', fg: t.ink },
    4: { bg: 'rgba(196,255,235,0.18)', fg: t.ink },
    8: { bg: 'rgba(140,216,255,0.30)', fg: t.ink },
    16: { bg: 'rgba(140,216,255,0.45)', fg: t.ink },
    32: { bg: 'rgba(46,230,176,0.38)', fg: t.ink },
    64: { bg: 'rgba(46,230,176,0.55)', fg: t.onAccent },
    128: { bg: 'rgba(46,230,176,0.75)', fg: t.onAccent },
    256: { bg: 'rgba(255,122,107,0.55)', fg: '#2A0B06' },
    512: { bg: 'rgba(255,122,107,0.75)', fg: '#2A0B06' },
    1024: { bg: t.coral, fg: '#2A0B06' },
    2048: { bg: t.mint, fg: t.onAccent },
  };
  return scale[value] ?? { bg: t.mint, fg: t.onAccent };
}

function TileView({ tile, step, size, level }: {
  tile: Tile2048; step: number; size: number; level: AnimationLevel;
}) {
  const { t } = useStore();
  const x = useSharedValue(tile.col * step);
  const y = useSharedValue(tile.row * step);
  const scale = useSharedValue(tile.spawned && level !== 'off' ? 0.4 : 1);
  const prevValue = useRef(tile.value);

  useEffect(() => {
    const duration = level === 'full' ? 150 : level === 'gentle' ? 90 : 0;
    x.value = duration ? withTiming(tile.col * step, { duration }) : tile.col * step;
    y.value = duration ? withTiming(tile.row * step, { duration }) : tile.row * step;
  }, [tile.col, tile.row, step, level, x, y]);

  useEffect(() => {
    if (level === 'off') { scale.value = 1; return; }
    if (tile.merged && prevValue.current !== tile.value) {
      scale.value = 1.22;
      scale.value = withSpring(1, { damping: 13, stiffness: 320 });
    } else if (tile.spawned) {
      scale.value = withSpring(1, { damping: 15, stiffness: 300 });
    }
    prevValue.current = tile.value;
  }, [tile.value, tile.merged, tile.spawned, level, scale]);

  const anim = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));
  const colors = tileColors(tile.value, t);
  const fontSize = tile.value < 100 ? size * 0.42 : tile.value < 1000 ? size * 0.34 : size * 0.27;

  return (
    <Animated.View style={[styles.tile, {
      width: size, height: size, backgroundColor: colors.bg,
      borderColor: t.border, zIndex: tile.merged ? 3 : 2,
    }, anim]}>
      <Text style={{ fontFamily: FONT_DISPLAY_X, fontSize, color: colors.fg }}>{tile.value}</Text>
    </Animated.View>
  );
}

interface Snapshot { tiles: Tile2048[]; score: number; nextId: number }

export function Game2048({ onExit, animationLevel }: GameProps) {
  const { t } = useStore();
  const level = useAnimationLevel(animationLevel);
  const [width, onLayout] = useMeasuredWidth();
  const boardSize = Math.min(width, 460);
  const inner = boardSize - 16;
  const tileSize = (inner - GAP * 3) / 4;
  const step = tileSize + GAP;

  const idCounter = useRef(1);
  const [tiles, setTiles] = useState<Tile2048[]>(() => {
    const init = initialTiles(1);
    idCounter.current = init.nextId;
    return init.tiles;
  });
  const [score, setScore] = useState(0);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [won, setWon] = useState(false);
  const [keepGoing, setKeepGoing] = useState(false);
  const { best, record } = useBest('games:2048:best', (c, cur) => c > cur);

  const board = useMemo(() => tilesToBoard(tiles), [tiles]);
  const gameOver = !canMove(board);
  const showWin = won && !keepGoing && !gameOver;

  const move = useCallback((dir: Direction) => {
    if (gameOver || showWin) return;
    setTiles((prev) => {
      const res = moveTiles(prev, dir, idCounter.current);
      if (!res.moved) return prev;
      setHistory((h) => [...h.slice(-49), { tiles: prev, score, nextId: idCounter.current }]);
      idCounter.current = res.nextId;
      setScore((s) => {
        const next = s + res.gained;
        record(next);
        return next;
      });
      if (!won && hasWon2048(tilesToBoard(res.tiles))) setWon(true);
      return res.tiles;
    });
  }, [gameOver, showWin, score, record, won]);

  const moveRef = useRef(move);
  moveRef.current = move;

  const newGame = useCallback(() => {
    const init = initialTiles(idCounter.current);
    idCounter.current = init.nextId;
    setTiles(init.tiles);
    setScore(0);
    setHistory([]);
    setWon(false);
    setKeepGoing(false);
  }, []);

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setTiles(last.tiles.map((tile) => ({ ...tile, spawned: false, merged: false })));
    setScore(last.score);
    idCounter.current = last.nextId;
    setHistory((h) => h.slice(0, -1));
  };

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 18 || Math.abs(g.dy) > 18,
    onPanResponderRelease: (_e, g) => {
      const { dx, dy } = g;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      moveRef.current(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    },
  }), []);

  // Web keyboard: arrows + WASD.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handler = (e: { key: string; preventDefault: () => void }) => {
      const map: Record<string, Direction> = {
        ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
        w: 'up', s: 'down', a: 'left', d: 'right',
      };
      const dir = map[e.key];
      if (dir) { e.preventDefault(); moveRef.current(dir); }
    };
    const g = globalThis as unknown as {
      addEventListener: (type: string, fn: typeof handler) => void;
      removeEventListener: (type: string, fn: typeof handler) => void;
    };
    g.addEventListener('keydown', handler);
    return () => g.removeEventListener('keydown', handler);
  }, []);

  const arrowBtn = (dir: Direction, Icon: typeof ChevronUp, label: string) => (
    <Press onPress={() => move(dir)} label={label}>
      <Glass style={styles.arrowBtn}><Icon size={24} color={t.ink} /></Glass>
    </Press>
  );

  return (
    <GameShell
      title="2048" subtitle="Swipe, tap arrows, or use arrow keys. Merge to 2048."
      onExit={onExit} level={level}
    >
      <View onLayout={onLayout} style={{ alignItems: 'center', gap: 14 }}>
        <View style={{ width: boardSize, gap: 14 }}>
          <Animated.View entering={entering(level, 1)} style={styles.metaRow}>
            <StatPill label="Score" value={String(score)} />
            <StatPill icon={Trophy} label="Best" value={String(best ?? 0)} />
            <StatPill icon={Crown} label="Top tile" value={String(maxTile(board))} />
          </Animated.View>

          <Animated.View entering={entering(level, 2)}>
            <Glass strong style={{ padding: 8, borderRadius: 22 }}>
              <View
                {...pan.panHandlers}
                style={{ width: inner, height: inner, position: 'relative' }}
              >
                {Array.from({ length: 16 }, (_, i) => (
                  <View key={i} style={[styles.cellBg, {
                    width: tileSize, height: tileSize,
                    left: (i % 4) * step, top: Math.floor(i / 4) * step,
                    backgroundColor: t.chip, borderColor: t.border,
                  }]} />
                ))}
                {tiles.map((tile) => (
                  <TileView key={tile.id} tile={tile} step={step} size={tileSize} level={level} />
                ))}

                {showWin && (
                  <OverlayPanel
                    icon={Crown} title="2048 reached"
                    body={`Score ${score}. Keep pushing for 4096, or start a fresh board.`}
                    level={level}
                  >
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                      <ActionButton label="Keep going" primary onPress={() => setKeepGoing(true)} />
                      <ActionButton label="New game" icon={RotateCcw} onPress={newGame} />
                    </View>
                  </OverlayPanel>
                )}
                {gameOver && (
                  <OverlayPanel
                    icon={Trophy} title="No moves left"
                    body={`Final score ${score} · top tile ${maxTile(board)}${best !== null && score >= best ? ' · new best' : ''}.`}
                    level={level}
                  >
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                      <ActionButton label="Play again" icon={RotateCcw} primary onPress={newGame} />
                      {history.length > 0 && <ActionButton label="Undo last" icon={Undo2} onPress={undo} />}
                    </View>
                  </OverlayPanel>
                )}
              </View>
            </Glass>
          </Animated.View>

          <Animated.View entering={entering(level, 3)} style={styles.controls}>
            <View style={{ alignItems: 'center', gap: 6 }}>
              {arrowBtn('up', ChevronUp, 'Move up')}
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {arrowBtn('left', ChevronLeft, 'Move left')}
                {arrowBtn('down', ChevronDown, 'Move down')}
                {arrowBtn('right', ChevronRight, 'Move right')}
              </View>
            </View>
            <View style={{ gap: 8, flex: 1 }}>
              <ActionButton label="New game" icon={RotateCcw} primary onPress={newGame} />
              <ActionButton label="Undo" icon={Undo2} onPress={undo} disabled={history.length === 0} />
              <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.faint, textAlign: 'center' }}>
                {Platform.OS === 'web' ? 'Arrow keys / WASD work too' : 'Swipe the board to slide'}
              </Text>
            </View>
          </Animated.View>
        </View>
      </View>
    </GameShell>
  );
}

const styles = StyleSheet.create({
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cellBg: { position: 'absolute', borderRadius: 14, borderWidth: 1 },
  tile: {
    position: 'absolute', left: 0, top: 0, borderRadius: 14, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  controls: { flexDirection: 'row', gap: 18, alignItems: 'flex-start' },
  arrowBtn: { width: 56, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
