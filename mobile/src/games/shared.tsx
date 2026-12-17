import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Text } from '../text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { ChevronLeft, type LucideIcon } from 'lucide-react-native';
import { useStore, type MotionMode } from '../theme';
import { FONT_BODY, FONT_DISPLAY, FONT_DISPLAY_X, FONT_MED, FONT_SEMI, Glass, Press } from '../components';

export type AnimationLevel = MotionMode; // 'full' | 'gentle' | 'off'

export interface GameProps {
  onExit?: () => void;
  /** Overrides the app motion setting for this game. */
  animationLevel?: AnimationLevel;
}

/** Effective animation level: explicit prop wins, else app settings. */
export function useAnimationLevel(prop?: AnimationLevel): AnimationLevel {
  const { settings, reduceMotion } = useStore();
  if (prop) return prop;
  if (reduceMotion) return 'off';
  return settings.motion;
}

/** Entrance animation honouring the level (undefined = no animation). */
export function entering(level: AnimationLevel, index = 0) {
  if (level === 'off') return undefined;
  const delay = level === 'gentle' ? index * 25 : index * 60;
  return FadeInDown.delay(delay).springify().damping(19).stiffness(210);
}

export function popIn(level: AnimationLevel) {
  if (level === 'off') return undefined;
  return ZoomIn.springify().damping(15).stiffness(260);
}

/** Measure container width so boards size correctly wherever parent embeds them. */
export function useMeasuredWidth(fallback = 340): [number, (e: LayoutChangeEvent) => void] {
  const [width, setWidth] = useState(fallback);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setWidth(w);
  }, []);
  return [width, onLayout];
}

/** Persisted best value (AsyncStorage). `better` decides when to replace. */
export function useBest(key: string, better: (candidate: number, current: number) => boolean) {
  const [best, setBest] = useState<number | null>(null);
  const betterRef = useRef(better);
  betterRef.current = better;
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(key)
      .then((raw) => { if (live && raw !== null) setBest(Number(raw)); })
      .catch(() => {});
    return () => { live = false; };
  }, [key]);
  const record = useCallback((value: number) => {
    setBest((prev) => {
      if (prev === null || betterRef.current(value, prev)) {
        AsyncStorage.setItem(key, String(value)).catch(() => {});
        return value;
      }
      return prev;
    });
  }, [key]);
  return { best, record };
}

export function formatClock(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Header + entrance wrapper shared by all four games. Parent owns the
 *  surrounding screen/background; this renders content only. */
export function GameShell({ title, subtitle, onExit, level, right, children }: {
  title: string;
  subtitle: string;
  onExit?: () => void;
  level: AnimationLevel;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { t } = useStore();
  return (
    <View style={{ width: '100%' }}>
      <Animated.View entering={entering(level, 0)} style={styles.header}>
        {onExit ? (
          <Press onPress={onExit} label="Back to games">
            <Glass style={styles.backBtn}><ChevronLeft size={22} color={t.ink} /></Glass>
          </Press>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: t.ink }]}>{title}</Text>
          <Text style={[styles.subtitle, { color: t.muted }]}>{subtitle}</Text>
        </View>
        {right}
      </Animated.View>
      {children}
    </View>
  );
}

export function StatPill({ icon: Icon, label, value, accent }: {
  icon?: LucideIcon; label: string; value: string; accent?: boolean;
}) {
  const { t } = useStore();
  return (
    <Glass style={styles.pill}>
      {Icon ? <Icon size={15} color={accent ? t.coral : t.mint} /> : null}
      <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted }}>{label}</Text>
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: accent ? t.coral : t.ink }}>{value}</Text>
    </Glass>
  );
}

export function Segmented<T extends string>({ options, value, onChange, level }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  level: AnimationLevel;
}) {
  const { t } = useStore();
  return (
    <Animated.View entering={entering(level, 1)}>
      <Glass style={styles.segmented}>
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <View key={opt.value} style={{ flex: 1 }}>
              <Press onPress={() => onChange(opt.value)} label={opt.label}>
                <View style={[styles.segment, active && { backgroundColor: t.mint }]}>
                  <Text style={{
                    fontFamily: FONT_SEMI, fontSize: 13,
                    color: active ? t.onAccent : t.muted,
                  }}>{opt.label}</Text>
                </View>
              </Press>
            </View>
          );
        })}
      </Glass>
    </Animated.View>
  );
}

export function ActionButton({ label, icon: Icon, onPress, primary, coral, disabled }: {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  primary?: boolean;
  coral?: boolean;
  disabled?: boolean;
}) {
  const { t } = useStore();
  const bg = primary ? (coral ? t.coral : t.mint) : t.chip;
  const fg = primary ? (coral ? '#2A0B06' : t.onAccent) : t.ink;
  return (
    <Press onPress={onPress} label={label} disabled={disabled}>
      <View style={[styles.action, { backgroundColor: bg, borderColor: primary ? bg : t.border }]}>
        {Icon ? <Icon size={17} color={fg} /> : null}
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: fg }}>{label}</Text>
      </View>
    </Press>
  );
}

/** Result / overlay panel shown over a board. */
export function OverlayPanel({ icon: Icon, title, body, level, children }: {
  icon: LucideIcon;
  title: string;
  body: string;
  level: AnimationLevel;
  children?: React.ReactNode;
}) {
  const { t } = useStore();
  return (
    <Animated.View entering={popIn(level)} style={styles.overlayWrap}>
      <Glass strong style={styles.overlay}>
        <Icon size={40} color={t.mint} />
        <Text style={{ fontFamily: FONT_DISPLAY_X, fontSize: 26, color: t.ink, textAlign: 'center' }}>{title}</Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, textAlign: 'center', lineHeight: 21 }}>{body}</Text>
        {children}
      </Glass>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  backBtn: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: FONT_DISPLAY_X, fontSize: 27, letterSpacing: -0.5 },
  subtitle: { fontFamily: FONT_BODY, fontSize: 13.5, marginTop: 2, lineHeight: 19 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999,
  },
  segmented: { flexDirection: 'row', padding: 4, borderRadius: 18, gap: 4 },
  segment: {
    minHeight: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    paddingHorizontal: 8,
  },
  action: {
    minHeight: 48, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
  },
  overlayWrap: {
    ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center',
    padding: 18, zIndex: 10,
  },
  overlay: { padding: 26, alignItems: 'center', gap: 10, width: '100%', maxWidth: 380 },
});

export { FONT_BODY, FONT_DISPLAY, FONT_DISPLAY_X, FONT_MED, FONT_SEMI };
