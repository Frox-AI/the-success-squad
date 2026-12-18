import React, { useEffect, useRef, useState } from 'react';
import {
  Platform, Pressable, StyleSheet, useWindowDimensions, View,
  type StyleProp, type ViewStyle,
} from 'react-native';
import { Text } from './text';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  cancelAnimation, Easing, FadeIn, FadeInDown, useAnimatedStyle,
  useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { useStore } from './theme';

/* =====================================================================
   Motion system. One rule everywhere: transform + opacity only, and
   every animation reads the Settings level (Full / Gentle / Off) plus
   the OS reduced-motion flag via useStore().reduceMotion.
     full   — springs, stagger, drift, tilt, shine
     gentle — fades + tiny moves, slow drift, no tilt/bounce
     off    — static (also forced by system reduced motion)
   ===================================================================== */

export type MotionLevel = 'full' | 'gentle' | 'off';
export function useMotionLevel(): MotionLevel {
  const { settings, reduceMotion } = useStore();
  if (reduceMotion || settings.motion === 'off') return 'off';
  return settings.motion === 'gentle' ? 'gentle' : 'full';
}

/* ---------------- Responsive layout ---------------- */
export interface Layout {
  width: number; height: number;
  /** >=900: glass sidebar + wide multi-column. 900 (not 1024) so Chrome
      "Desktop site" mode on phones (~980 CSS px viewport) gets desktop. */
  desktop: boolean;
  /** 700–899: topbar + 2–3 columns */
  tablet: boolean;
  /** <700: phone tab bar */
  mobile: boolean;
  /** max content column width for the breakpoint */
  contentWidth: number;
  /** grid columns for card tiles at this width */
  tileCols: number;
  bookCols: number;
}
/**
 * Real layout-viewport size on web. NOT useWindowDimensions: RN Web
 * computes width = visualViewport.width * visualViewport.scale, so in
 * Chrome Android "Desktop site" mode (layout viewport ~980px, overview
 * scale ~0.39) it reports ~384 and the desktop layout never triggers —
 * Heitik's exact bug. documentElement.clientWidth is the layout
 * viewport: ~980 in Desktop-site mode, device width normally, real
 * window width on desktop.
 */
function useWebViewport(): { width: number; height: number } | null {
  const read = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return null;
    const el = document.documentElement;
    return { width: el.clientWidth, height: el.clientHeight };
  };
  const [vp, setVp] = useState(read);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onResize = () => setVp(read());
    onResize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  return vp;
}

export function useLayout(): Layout {
  const rn = useWindowDimensions();
  const webVp = useWebViewport();
  const width = webVp?.width ?? rn.width;
  const height = webVp?.height ?? rn.height;
  // Desktop/tablet chrome is a WEB layout: sidebar + multi-column grids
  // for browser windows. Native (APK/iOS) always keeps the phone layout,
  // whatever the device width, so the app Heitik ships is unchanged.
  const web = Platform.OS === 'web';
  const desktop = web && width >= 900;
  const tablet = web && !desktop && width >= 700;
  return {
    width, height, desktop, tablet, mobile: !desktop && !tablet,
    contentWidth: desktop ? (width >= 1600 ? 1240 : 1180) : tablet ? 880 : 560,
    tileCols: desktop ? (width >= 1600 ? 5 : width >= 1200 ? 4 : 3) : tablet ? 3 : 2,
    bookCols: desktop && width >= 1280 ? 5 : desktop ? (width >= 1100 ? 4 : 3) : tablet ? 3 : 2,
  };
}
/** Percentage width for one cell of an n-column wrap grid (gap accounted loosely). */
export const colWidth = (cols: number): `${number}%` =>
  `${Math.floor((100 / cols - 1.6) * 10) / 10}%` as `${number}%`;

/* ---------------- Ambient glass background ----------------
   The light sources the glass refracts, now alive: three glows drift on
   long offset loops and a soft sheen sweeps diagonally across the pane
   every ~14s. Gentle = half the travel, twice as slow. Off = static. */
export function AmbientBackground() {
  const { t } = useStore();
  const level = useMotionLevel();
  const a = useSharedValue(0);
  const b = useSharedValue(0);
  const c = useSharedValue(0);
  const sheen = useSharedValue(0);
  useEffect(() => {
    if (level === 'off') {
      [a, b, c, sheen].forEach((v) => { cancelAnimation(v); v.value = 0; });
      return;
    }
    const slow = level === 'gentle' ? 2 : 1;
    const drift = (v: typeof a, ms: number) => {
      v.value = withRepeat(
        withTiming(1, { duration: ms * slow, easing: Easing.inOut(Easing.sin) }), -1, true);
    };
    drift(a, 16000); drift(b, 21000); drift(c, 13000);
    sheen.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 9000 * slow }),
        withTiming(1, { duration: 4200 * slow, easing: Easing.inOut(Easing.quad) }),
      ), -1, false);
    return () => [a, b, c, sheen].forEach((v) => cancelAnimation(v));
  }, [level, a, b, c, sheen]);

  const amp = level === 'gentle' ? 22 : 52;
  const styleA = useAnimatedStyle(() => ({
    transform: [
      { translateX: a.value * amp }, { translateY: a.value * amp * 0.7 },
      { scale: 1 + a.value * 0.12 },
    ],
    opacity: 0.85 + a.value * 0.15,
  }));
  const styleB = useAnimatedStyle(() => ({
    transform: [
      { translateX: -b.value * amp }, { translateY: -b.value * amp * 0.6 },
      { scale: 1.08 - b.value * 0.1 },
    ],
  }));
  const styleC = useAnimatedStyle(() => ({
    transform: [
      { translateX: -c.value * amp * 0.8 }, { translateY: c.value * amp * 0.9 },
    ],
    opacity: 0.7 + c.value * 0.3,
  }));
  const styleSheen = useAnimatedStyle(() => ({
    transform: [
      { translateX: -420 + sheen.value * 1500 },
      { rotate: '18deg' },
    ],
    opacity: sheen.value > 0 && sheen.value < 1 ? 0.5 : 0,
  }));

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={[styles.glow, styleA, { backgroundColor: t.glowMint, top: -150, left: -110 }]} />
      <Animated.View style={[styles.glow, styleB, { backgroundColor: t.glowCoral, bottom: -170, right: -120 }]} />
      <Animated.View style={[styles.glowSmall, styleC, { backgroundColor: t.glowIce, top: '36%', right: -150 }]} />
      {level === 'full' && (
        <Animated.View style={[styles.sheen, styleSheen]}>
          <LinearGradient
            colors={['transparent', t.specular, 'transparent']}
            start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
            style={{ flex: 1, opacity: 0.16 }}
          />
        </Animated.View>
      )}
    </View>
  );
}

/* ---------------- Screen transition ----------------
   Keyed by route in App: fade + rise + settle spring on every nav
   change. Gentle fades only; off renders plainly. */
export function ScreenTransition({ routeKey, children }: {
  routeKey: string; children: React.ReactNode;
}) {
  const level = useMotionLevel();
  // Native fail-safe: never start at opacity 0. Reanimated layout
  // (entering) animations nested inside a ScrollView can stick at
  // their initial values on Android, leaving a blank screen; a
  // translate-only spring is always visible even if it never runs.
  const v = useSharedValue(0);
  useEffect(() => {
    if (Platform.OS === 'web' || level === 'off') return;
    v.value = 0;
    v.value = withSpring(1, { damping: 21, stiffness: 230, mass: 0.9 });
  }, [routeKey, level, v]);
  const nativeAnim = useAnimatedStyle(() => ({
    opacity: 0.92 + v.value * 0.08,
    transform: [{ translateY: (1 - v.value) * 18 }],
  }));
  if (level === 'off') return <View style={{ flex: 1 }}>{children}</View>;
  if (Platform.OS !== 'web') {
    return (
      <Animated.View key={routeKey} style={[{ flex: 1 }, nativeAnim]}>
        {children}
      </Animated.View>
    );
  }
  const entering = level === 'gentle'
    ? FadeIn.duration(220)
    : FadeInDown.duration(1).springify().damping(21).stiffness(230).mass(0.9)
      .withInitialValues({ transform: [{ translateY: 26 }, { scale: 0.992 }], opacity: 0 });
  return (
    <Animated.View key={routeKey} entering={entering} style={{ flex: 1 }}>
      {children}
    </Animated.View>
  );
}

/* ---------------- Staggered entrance ---------------- */
export function Rise({ children, index = 0, style }: {
  children: React.ReactNode; index?: number; style?: StyleProp<ViewStyle>;
}) {
  const level = useMotionLevel();
  const delay = Math.min(index, 10) * (level === 'gentle' ? 22 : 52);
  // Native fail-safe (see ScreenTransition): content is visible from
  // the first frame (opacity >= 0.85, small translate) so a stuck
  // entrance animation can never blank a tab like More did.
  const v = useSharedValue(0);
  useEffect(() => {
    if (Platform.OS === 'web' || level === 'off') return;
    v.value = withDelay(delay, level === 'gentle'
      ? withTiming(1, { duration: 260 })
      : withSpring(1, { damping: 19, stiffness: 215 }));
  }, [delay, level, v]);
  const nativeAnim = useAnimatedStyle(() => ({
    opacity: 0.85 + v.value * 0.15,
    transform: [{ translateY: (1 - v.value) * 14 }],
  }));
  if (level === 'off') return <View style={style}>{children}</View>;
  if (Platform.OS !== 'web') {
    return <Animated.View style={[style, nativeAnim]}>{children}</Animated.View>;
  }
  const entering = level === 'gentle'
    ? FadeIn.delay(delay).duration(260)
    : FadeInDown.delay(delay).springify().damping(19).stiffness(215);
  return <Animated.View entering={entering} style={style}>{children}</Animated.View>;
}

/* ---------------- Press / hover / tilt card ----------------
   Press: scale 0.97 spring. Web hover: lift + shine sweep + (full
   motion) pointer-tracked tilt. Focus: mint ring (web keyboard nav). */
export function Press({
  children, onPress, style, label, disabled, shine = false, tilt = false, grow = false,
  selected, busy, hint, role = 'button',
}: {
  children: React.ReactNode; onPress?: () => void; style?: StyleProp<ViewStyle>;
  label?: string; disabled?: boolean;
  /** announced to screen readers via accessibilityState */
  selected?: boolean; busy?: boolean;
  /** accessibilityHint: what happens on activation */
  hint?: string;
  role?: 'button' | 'tab' | 'checkbox' | 'radio' | 'link';
  /** diagonal shine sweep on hover/press */
  shine?: boolean;
  /** pointer-tracked 3D tilt on web hover (full motion only) */
  tilt?: boolean;
  /** flex:1 wrapper so grid cells stretch */
  grow?: boolean;
}) {
  const { t } = useStore();
  const level = useMotionLevel();
  const scale = useSharedValue(1);
  const lift = useSharedValue(0);
  const rx = useSharedValue(0);
  const ry = useSharedValue(0);
  const shineX = useSharedValue(0);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const box = useRef({ w: 1, h: 1 });

  const anim = useAnimatedStyle(() => ({
    transform: [
      { perspective: 900 },
      { scale: scale.value * (1 + lift.value * 0.012) },
      { translateY: -lift.value * 3 },
      { rotateX: `${rx.value}deg` },
      { rotateY: `${ry.value}deg` },
    ],
  }));
  const shineAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: -260 + shineX.value * 640 }, { rotate: '16deg' }],
    opacity: shineX.value > 0 && shineX.value < 1 ? 0.55 : 0,
  }));

  const sweep = () => {
    if (!shine || level === 'off') return;
    shineX.value = 0;
    shineX.value = withTiming(1, { duration: 650, easing: Easing.out(Easing.quad) });
  };
  const settle = (pressed: boolean) => {
    if (level === 'off') return;
    scale.value = withSpring(pressed ? 0.97 : 1, { damping: 17, stiffness: 320 });
  };

  return (
    <Pressable
      accessibilityRole={role} accessibilityLabel={label} accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled, selected: !!selected, busy: !!busy }}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => { settle(true); sweep(); }}
      onPressOut={() => settle(false)}
      onHoverIn={() => {
        setHovered(true); sweep();
        if (level !== 'off') lift.value = withSpring(1, { damping: 18, stiffness: 260 });
      }}
      onHoverOut={() => {
        setHovered(false);
        if (level !== 'off') {
          lift.value = withSpring(0, { damping: 18, stiffness: 260 });
          rx.value = withSpring(0, { damping: 16, stiffness: 200 });
          ry.value = withSpring(0, { damping: 16, stiffness: 200 });
        }
      }}
      // Pointer-tracked tilt is web-only; RN types don't carry mouse
      // coordinates, so read them defensively off the native event.
      onPointerMove={tilt && Platform.OS === 'web' && level === 'full' ? (e) => {
        const ne = e.nativeEvent as unknown as { offsetX?: number; offsetY?: number };
        if (ne.offsetX === undefined || ne.offsetY === undefined) return;
        const px = ne.offsetX / Math.max(box.current.w, 1) - 0.5;
        const py = ne.offsetY / Math.max(box.current.h, 1) - 0.5;
        ry.value = withSpring(px * 7, { damping: 20, stiffness: 220 });
        rx.value = withSpring(-py * 7, { damping: 20, stiffness: 220 });
      } : undefined}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        { minHeight: 44, borderRadius: 24 },
        grow ? { flex: 1 } : null,
        focused && Platform.OS === 'web'
          ? ({ outlineStyle: 'solid', outlineWidth: 2, outlineColor: t.mint, outlineOffset: 2 } as ViewStyle)
          : null,
        hovered && Platform.OS === 'web' ? ({ cursor: 'pointer' } as ViewStyle) : null,
      ]}
    >
      <Animated.View
        onLayout={(e) => { box.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }; }}
        style={[anim, style, disabled ? { opacity: 0.5 } : null]}
      >
        {children}
        {shine && level !== 'off' && (
          <Animated.View pointerEvents="none" style={[styles.shineWrap, shineAnim]}>
            <LinearGradient
              colors={['transparent', t.specular, 'transparent']}
              start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
              style={{ flex: 1, opacity: 0.28 }}
            />
          </Animated.View>
        )}
      </Animated.View>
    </Pressable>
  );
}

/* ---------------- Icon bounce (tab / nav activation) ---------------- */
export function Bounce({ active, children }: { active: boolean; children: React.ReactNode }) {
  const level = useMotionLevel();
  const s = useSharedValue(1);
  const y = useSharedValue(0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!active || level !== 'full') return;
    s.value = withSequence(
      withSpring(1.22, { damping: 9, stiffness: 420 }),
      withSpring(1, { damping: 13, stiffness: 300 }),
    );
    y.value = withSequence(
      withSpring(-3, { damping: 10, stiffness: 420 }),
      withSpring(0, { damping: 13, stiffness: 300 }),
    );
  }, [active, level, s, y]);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scale: s.value }, { translateY: y.value }],
  }));
  return <Animated.View style={anim}>{children}</Animated.View>;
}

/* ---------------- Animated counter ---------------- */
export function AnimatedCounter({ value, style, format }: {
  value: number; style?: StyleProp<import('react-native').TextStyle>;
  format?: (n: number) => string;
}) {
  const level = useMotionLevel();
  const [shown, setShown] = useState(level === 'off' ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (level === 'off') { setShown(value); from.current = value; return; }
    const start = from.current;
    const t0 = Date.now();
    const dur = level === 'gentle' ? 500 : 950;
    let raf = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = start + (value - start) * eased;
      setShown(cur);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, level]);
  const text = format ? format(shown) : Math.round(shown).toLocaleString('en-IN');
  return <Text style={style}>{text}</Text>;
}

/* ---------------- Progress ring (svg) ---------------- */
export function ProgressRing({ progress, size = 92, stroke = 9, color, track, children }: {
  /** 0..1 */
  progress: number; size?: number; stroke?: number;
  color?: string; track?: string; children?: React.ReactNode;
}) {
  const { t } = useStore();
  const level = useMotionLevel();
  const target = Math.max(0, Math.min(1, progress));
  const [shown, setShown] = useState(level === 'off' ? target : 0);
  useEffect(() => {
    if (level === 'off') { setShown(target); return; }
    const t0 = Date.now();
    const dur = level === 'gentle' ? 550 : 1000;
    let raf = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / dur);
      setShown(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, level]);
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track ?? t.chip}
          strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color ?? t.mint}
          strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${circ} ${circ}`}
          strokeDashoffset={circ * (1 - shown)} />
      </Svg>
      {children}
    </View>
  );
}

/* ---------------- Animated bar (scaleX, transform-only) ---------------- */
export function AnimatedBar({ progress, color, height = 10, delay = 0 }: {
  progress: number; color?: string; height?: number; delay?: number;
}) {
  const { t } = useStore();
  const level = useMotionLevel();
  const v = useSharedValue(level === 'off' ? progress : 0);
  useEffect(() => {
    const target = Math.max(0, Math.min(1, progress));
    if (level === 'off') { v.value = target; return; }
    v.value = withTiming(target, {
      duration: level === 'gentle' ? 500 : 900, easing: Easing.out(Easing.cubic),
    });
    // delay handled by stagger wrapper; kept for API symmetry
    void delay;
  }, [progress, level, v, delay]);
  const anim = useAnimatedStyle(() => ({
    transform: [{ scaleX: Math.max(v.value, 0.001) }],
  }));
  return (
    <View style={{
      height, borderRadius: height / 2, backgroundColor: t.chip, overflow: 'hidden',
    }}>
      <Animated.View style={[anim, {
        height, width: '100%', borderRadius: height / 2,
        backgroundColor: color ?? t.mint, transformOrigin: 'left center',
      } as ViewStyle]} />
    </View>
  );
}

/* ---------------- Skeleton shimmer ---------------- */
export function Skeleton({ height = 96, style }: { height?: number; style?: StyleProp<ViewStyle> }) {
  const { t } = useStore();
  const level = useMotionLevel();
  const x = useSharedValue(0);
  const o = useSharedValue(0.6);
  useEffect(() => {
    if (level === 'off') return;
    x.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1, false);
    o.value = withRepeat(withTiming(1, { duration: 750 }), -1, true);
    return () => { cancelAnimation(x); cancelAnimation(o); };
  }, [level, x, o]);
  const sweep = useAnimatedStyle(() => ({
    transform: [{ translateX: -240 + x.value * 720 }, { rotate: '14deg' }],
    opacity: 0.5,
  }));
  const pulse = useAnimatedStyle(() => ({ opacity: level === 'off' ? 0.7 : o.value }));
  return (
    <Animated.View style={[pulse, {
      height, borderRadius: 24, backgroundColor: t.glassStrong,
      borderWidth: 1, borderColor: t.border, marginBottom: 12, overflow: 'hidden',
    }, style]}>
      {level !== 'off' && (
        <Animated.View pointerEvents="none" style={[styles.shineWrap, sweep]}>
          <LinearGradient
            colors={['transparent', t.specular, 'transparent']}
            start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }}
            style={{ flex: 1, opacity: 0.35 }}
          />
        </Animated.View>
      )}
    </Animated.View>
  );
}

/* ---------------- Answer feedback: pop when right, shake when wrong ---------------- */
export function AnswerFeedback({ state, children }: {
  state: 'idle' | 'correct' | 'wrong'; children: React.ReactNode;
}) {
  const level = useMotionLevel();
  const x = useSharedValue(0);
  const s = useSharedValue(1);
  const prev = useRef(state);
  useEffect(() => {
    if (state === prev.current) return;
    prev.current = state;
    if (level === 'off' || state === 'idle') return;
    if (state === 'correct') {
      s.value = withSequence(
        withSpring(level === 'gentle' ? 1.015 : 1.035, { damping: 10, stiffness: 380 }),
        withSpring(1, { damping: 14, stiffness: 300 }),
      );
    } else if (level === 'full') {
      x.value = withSequence(
        withTiming(-7, { duration: 55 }), withTiming(6, { duration: 55 }),
        withTiming(-4, { duration: 55 }), withTiming(3, { duration: 55 }),
        withTiming(0, { duration: 60 }),
      );
    }
  }, [state, level, x, s]);
  const anim = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { scale: s.value }],
  }));
  return <Animated.View style={anim}>{children}</Animated.View>;
}

/* ---------------- Flip card (flashcards) ---------------- */
export function FlipCard({ flipped, front, back, height = 300 }: {
  flipped: boolean; front: React.ReactNode; back: React.ReactNode; height?: number;
}) {
  const level = useMotionLevel();
  const rot = useSharedValue(0);
  useEffect(() => {
    const target = flipped ? 180 : 0;
    rot.value = level === 'off'
      ? target
      : withSpring(target, { damping: level === 'gentle' ? 22 : 16, stiffness: 170 });
  }, [flipped, level, rot]);
  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1100 }, { rotateY: `${rot.value}deg` }],
    opacity: rot.value > 90 ? 0 : 1,
  }));
  const backStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1100 }, { rotateY: `${rot.value - 180}deg` }],
    opacity: rot.value > 90 ? 1 : 0,
  }));
  return (
    <View style={{ height }}>
      <Animated.View style={[styles.flipFace, frontStyle]} pointerEvents={flipped ? 'none' : 'auto'}>
        {front}
      </Animated.View>
      <Animated.View style={[styles.flipFace, backStyle]} pointerEvents={flipped ? 'auto' : 'none'}>
        {back}
      </Animated.View>
    </View>
  );
}

/* ---------------- Onboarding parallax + spring dots ---------------- */
export function FloatLayer({ depth = 1, children, style }: {
  depth?: number; children: React.ReactNode; style?: StyleProp<ViewStyle>;
}) {
  const level = useMotionLevel();
  const v = useSharedValue(0);
  useEffect(() => {
    if (level === 'off') return;
    v.value = withRepeat(
      withTiming(1, { duration: (3400 + depth * 900) * (level === 'gentle' ? 1.6 : 1), easing: Easing.inOut(Easing.sin) }),
      -1, true);
    return () => cancelAnimation(v);
  }, [level, depth, v]);
  const amp = (level === 'gentle' ? 3 : 7) * depth;
  const anim = useAnimatedStyle(() => ({
    transform: [
      { translateY: (v.value - 0.5) * 2 * amp },
      { translateX: (v.value - 0.5) * amp * 0.8 },
    ],
  }));
  return <Animated.View style={[anim, style]}>{children}</Animated.View>;
}

export function SpringDots({ count, active, color, inactive }: {
  count: number; active: number; color: string; inactive: string;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: 7, justifyContent: 'center' }}>
      {Array.from({ length: count }, (_, i) => (
        <SpringDot key={i} active={i === active} color={color} inactive={inactive} />
      ))}
    </View>
  );
}
function SpringDot({ active, color, inactive }: { active: boolean; color: string; inactive: string }) {
  const level = useMotionLevel();
  const w = useSharedValue(active ? 28 : 8);
  useEffect(() => {
    const target = active ? 28 : 8;
    w.value = level === 'off' ? target : withSpring(target, { damping: 15, stiffness: 300 });
  }, [active, level, w]);
  const anim = useAnimatedStyle(() => ({
    width: w.value,
    transform: [{ scaleY: active ? 1 : 0.9 }],
  }));
  return (
    <Animated.View style={[anim, {
      height: 8, borderRadius: 4, backgroundColor: active ? color : inactive,
    }]} />
  );
}

/* ---------------- Sticky header blur driven by scroll ----------------
   Screen feeds scrollY (a shared value); the header pane fades/scales
   in as content slides under it. */
export function useScrollY() {
  return useSharedValue(0);
}
export function ScrollHeaderShade({ scrollY, children }: {
  scrollY: ReturnType<typeof useSharedValue<number>>; children: React.ReactNode;
}) {
  const level = useMotionLevel();
  const anim = useAnimatedStyle(() => {
    const p = level === 'off' ? (scrollY.value > 8 ? 1 : 0) : Math.min(1, Math.max(0, scrollY.value / 70));
    return { opacity: p, transform: [{ translateY: (1 - p) * -6 }] };
  });
  return <Animated.View pointerEvents="none" style={anim}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  glow: { position: 'absolute', width: 380, height: 380, borderRadius: 190 },
  glowSmall: { position: 'absolute', width: 280, height: 280, borderRadius: 140 },
  sheen: {
    position: 'absolute', top: -260, bottom: -260, left: 0, width: 190,
  },
  shineWrap: {
    position: 'absolute', top: -40, bottom: -40, left: 0, width: 130, zIndex: 3,
  },
  flipFace: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backfaceVisibility: 'hidden',
  },
});
