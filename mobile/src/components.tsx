import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Platform, RefreshControl, StyleSheet, TextInput,
  View, type NativeScrollEvent, type NativeSyntheticEvent,
  type StyleProp, type ViewStyle,
} from 'react-native';
import { Text } from './text';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertCircle, BookOpen, Bot, Briefcase, Calculator, Check, ChevronLeft, Dumbbell,
  FlaskConical, Globe2, Hammer, Inbox, Languages, MonitorSmartphone, Palette,
  Sprout, X, type LucideIcon,
} from 'lucide-react-native';
import { useStore } from './theme';
import { api, subjectsFor, type Question } from './api';
import {
  AmbientBackground, AnswerFeedback, Press, Rise, Skeleton, useLayout, useMotionLevel,
} from './motion';

export { Press, Rise, Skeleton, useLayout };
export const Ambient = AmbientBackground;

export const FONT_DISPLAY = 'Sora_700Bold';
export const FONT_DISPLAY_X = 'Sora_800ExtraBold';
export const FONT_BODY = 'Inter_400Regular';
export const FONT_MED = 'Inter_500Medium';
export const FONT_SEMI = 'Inter_600SemiBold';

export const SUBJECT_ICONS: Record<string, LucideIcon> = {
  English: Languages, Mathematics: Calculator, EVS: Sprout, Science: FlaskConical,
  'Social Science': Globe2, Computer: MonitorSmartphone, 'Computer Science': MonitorSmartphone,
  'Computational Thinking and Artificial Intelligence': Bot,
  'Information Technology': MonitorSmartphone,
  'Vocational Education': Hammer, 'Skill Education': Briefcase,
  Art: Palette, 'Physical Education': Dumbbell,
};
export const subjectIcon = (s: string): LucideIcon => SUBJECT_ICONS[s] ?? BookOpen;

/**
 * Frosted pane: real blur (expo-blur native / backdrop-filter web), a 1px
 * specular top edge, and a refraction-tinted border. Not a flat card.
 */
export function Glass({ children, style, strong }: {
  children?: React.ReactNode; style?: StyleProp<ViewStyle>; strong?: boolean;
}) {
  const { t } = useStore();
  const inner = (
    <>
      <LinearGradient
        pointerEvents="none"
        colors={['transparent', t.specular, 'transparent']}
        start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
        style={styles.specular}
      />
      {children}
    </>
  );
  const base: ViewStyle = {
    borderRadius: 24, borderWidth: 1, borderColor: t.border, overflow: 'hidden',
    backgroundColor: strong ? t.glassStrong : t.glass,
  };
  if (Platform.OS === 'web') {
    const webStyle = { ...base, backdropFilter: 'blur(18px) saturate(1.5)', WebkitBackdropFilter: 'blur(18px) saturate(1.5)' } as ViewStyle;
    return <View style={[webStyle, style]}>{inner}</View>;
  }
  return (
    <BlurView intensity={t.dark ? 42 : 60} tint={t.dark ? 'dark' : 'light'} style={[base, style]}>
      {inner}
    </BlurView>
  );
}

/**
 * Responsive page shell.
 *  desktop >=900 — content up to 1180 wide (sidebar lives in App);
 *    900 catches Chrome "Desktop site" mode (~980 CSS px) on phones
 *  tablet 700–899 — up to 880 (topbar lives in App)
 *  mobile <700 — up to 560, room for the floating tab bar
 * A glass header shade fades in as content scrolls under it
 * (scroll-linked blur/opacity), and pull-to-refresh is wired when the
 * screen passes onRefresh.
 */
export function Screen({
  children, title, subtitle, onBack, right, onRefresh, refreshing, wide,
}: {
  children: React.ReactNode; title?: string; subtitle?: string;
  onBack?: () => void; right?: React.ReactNode;
  onRefresh?: () => Promise<void> | void; refreshing?: boolean;
  /** reader-style screens that manage their own inner scroll width */
  wide?: boolean;
}) {
  const { t } = useStore();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const level = useMotionLevel();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => { scrollY.value = e.contentOffset.y; });
  const shade = useAnimatedStyle(() => {
    const p = level === 'off'
      ? (scrollY.value > 10 ? 1 : 0)
      : Math.min(1, Math.max(0, scrollY.value / 80));
    return { opacity: p };
  });
  const pad = layout.desktop ? (layout.width < 1100 ? 24 : 36) : layout.tablet ? 28 : 20;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AmbientBackground />
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingTop: insets.top + (layout.mobile ? 14 : 26),
          paddingHorizontal: pad,
          paddingBottom: layout.mobile ? 130 : 56,
          maxWidth: wide ? 1320 : layout.contentWidth,
          width: '100%', alignSelf: 'center',
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? (
          <RefreshControl
            refreshing={!!refreshing}
            onRefresh={() => { void onRefresh(); }}
            tintColor={t.mint}
            colors={[t.mint, t.coral]}
            progressBackgroundColor={t.dark ? '#0B2426' : '#FFFFFF'}
          />
        ) : undefined}
      >
        {(title || onBack) && (
          <View style={styles.header}>
            {onBack ? (
              <Press onPress={onBack} label="Go back">
                <Glass style={styles.backBtn}><ChevronLeft size={22} color={t.ink} /></Glass>
              </Press>
            ) : null}
            <View style={{ flex: 1 }}>
              {title ? (
                <Text accessibilityRole="header" style={[styles.title, { color: t.ink, fontSize: layout.desktop ? 34 : 28 }]}>
                  {title}
                </Text>
              ) : null}
              {subtitle ? <Text style={[styles.subtitle, { color: t.muted }]}>{subtitle}</Text> : null}
            </View>
            {right}
          </View>
        )}
        {children}
      </Animated.ScrollView>
      {/* Scroll-linked glass header shade: content blurs away under it. */}
      <Animated.View pointerEvents="none" style={[styles.headerShade, shade]}>
        <Glass strong style={{ flex: 1, borderRadius: 0, borderWidth: 0 }} />
      </Animated.View>
    </View>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const { t } = useStore();
  return (
    <Press onPress={onPress} label={label} selected={!!active} role="tab">
      <View style={[styles.chip, {
        backgroundColor: active ? t.mint : t.chip,
        borderColor: active ? t.mint : t.border,
      }]}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: active ? t.onAccent : t.ink }}>{label}</Text>
      </View>
    </Press>
  );
}

export function PrimaryButton({ label, onPress, loading, disabled, coral }: {
  label: string; onPress: () => void; loading?: boolean; disabled?: boolean; coral?: boolean;
}) {
  const { t } = useStore();
  return (
    <Press onPress={onPress} label={loading ? `${label}, loading` : label} disabled={disabled || loading} busy={!!loading} shine>
      <View style={[styles.primary, { backgroundColor: coral ? t.coral : t.mint }]}>
        {loading
          ? <ActivityIndicator color={t.onAccent} />
          : <Text style={{ fontFamily: FONT_SEMI, fontSize: 16, color: coral ? '#2A0B06' : t.onAccent }}>{label}</Text>}
      </View>
    </Press>
  );
}

export function Field({ label, error, ...props }: {
  label: string; error?: string;
} & React.ComponentProps<typeof TextInput>) {
  const { t } = useStore();
  const [focused, setFocused] = useState(false);
  const ring = useSharedValue(0);
  useEffect(() => { ring.value = withTiming(focused ? 1 : 0, { duration: 160 }); }, [focused, ring]);
  const glow = useAnimatedStyle(() => ({ opacity: ring.value * 0.55 }));
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 6 }}>{label}</Text>
      <View>
        <Animated.View pointerEvents="none" style={[styles.fieldGlow, glow, { borderColor: t.mint }]} />
        <TextInput
          {...props}
          placeholderTextColor={t.faint}
          accessibilityLabel={label}
          accessibilityHint={error ? `Error: ${error}` : undefined}
          onFocus={(e) => { setFocused(true); props.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); props.onBlur?.(e); }}
          style={[styles.input, {
            backgroundColor: t.input,
            borderColor: error ? t.danger : focused ? t.mint : t.border,
            color: t.ink,
          }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as ViewStyle) : null]}
        />
      </View>
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.danger, marginTop: 5 }}>{error}</Text> : null}
    </View>
  );
}

export function EmptyState({ title, body, actionLabel, onAction }: {
  title: string; body: string;
  /** Optional next step (clear filters, retry, go somewhere useful) so
   *  an empty state is never a dead end. */
  actionLabel?: string; onAction?: () => void;
}) {
  const { t } = useStore();
  return (
    <Glass style={styles.stateBox}>
      <Inbox size={30} color={t.muted} />
      <Text accessibilityRole="header" style={[styles.stateTitle, { color: t.ink }]}>{title}</Text>
      <Text style={[styles.stateBody, { color: t.muted }]}>{body}</Text>
      {actionLabel && onAction ? (
        <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
          <PrimaryButton label={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </Glass>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useStore();
  return (
    <Glass style={styles.stateBox}>
      <AlertCircle size={30} color={t.coral} />
      <Text accessibilityRole="header" style={[styles.stateTitle, { color: t.ink }]}>Something went wrong</Text>
      <Text style={[styles.stateBody, { color: t.muted }]}>{message}</Text>
      <View style={{ alignSelf: 'stretch', marginTop: 8 }}>
        <PrimaryButton label="Try again" onPress={onRetry} />
      </View>
    </Glass>
  );
}

/** Fetch hook with honest loading / error / retry + pull-to-refresh. */
export function useFetch<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nonce, setNonce] = useState(0);
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    let live = true;
    setLoading(true); setError(null);
    fnRef.current().then((d) => { if (live) { setData(d); setLoading(false); } })
      .catch((e: Error) => { if (live) { setError(e.message); setLoading(false); } });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce]);
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const d = await fnRef.current();
      setData(d); setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Refresh failed.');
    } finally { setRefreshing(false); }
  }, []);
  return { data, error, loading, refreshing, refresh, retry: () => setNonce((n) => n + 1) };
}

/** Live per-class subjects (/api/subjects?class=N) with the accurate
 *  local table as instant fallback, so Learn/Books never show a band
 *  union (e.g. no EVS in Class 1, no Skill Education in Class 10). */
export function useSubjects(cls: number): string[] {
  const live = useFetch(() => api.subjects(cls), [cls]);
  return live.data?.length ? live.data : subjectsFor(cls);
}

export function SectionTitle({ children }: { children: string }) {
  const { t } = useStore();
  return (
    <Text accessibilityRole="header" style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink, marginTop: 26, marginBottom: 12 }}>
      {children}
    </Text>
  );
}

/** MCQ card with correct-pop / wrong-shake feedback. Shared by Practice,
 *  Mock and Daily Challenge. */
export function QuestionCard({ q, onAnswered }: {
  q: Question; onAnswered?: (ok: boolean) => void;
}) {
  const { t } = useStore();
  const [picked, setPicked] = useState<number | null>(null);
  const state = picked === null ? 'idle' : picked === q.answer_index ? 'correct' : 'wrong';
  return (
    <AnswerFeedback state={state}>
      <Glass strong style={{ padding: 20 }}>
        <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted, marginBottom: 8 }}>
          {q.subject} · {q.chapter} · {q.difficulty}
        </Text>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 17, color: t.ink, lineHeight: 25, marginBottom: 16 }}>
          {q.question_en}
        </Text>
        <View style={{ gap: 10 }}>
          {q.options_en.map((opt, i) => {
            const isAnswer = i === q.answer_index;
            const isPicked = picked === i;
            const revealed = picked !== null;
            const bg = revealed && isAnswer ? t.mint : revealed && isPicked ? t.coral : t.chip;
            const fg = revealed && (isAnswer || isPicked) ? t.onAccent : t.ink;
            return (
              <Press key={i} disabled={revealed} selected={isPicked} role="radio"
                label={revealed && isAnswer ? `${opt}, correct answer`
                  : revealed && isPicked ? `${opt}, your answer, incorrect` : opt}
                onPress={() => { setPicked(i); onAnswered?.(isAnswer); }}>
                <View style={[styles.option, { backgroundColor: bg, borderColor: t.border }]}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 15, color: fg, flex: 1 }}>{opt}</Text>
                  {revealed && isAnswer && <Check size={20} color={fg} />}
                  {revealed && isPicked && !isAnswer && <X size={20} color={fg} />}
                </View>
              </Press>
            );
          })}
        </View>
        {picked !== null && q.explanation_en ? (
          <Rise index={0}>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21, marginTop: 16 }}>
              {picked === q.answer_index ? 'Correct. ' : 'Not quite. '}{q.explanation_en}
            </Text>
          </Rise>
        ) : null}
      </Glass>
    </AnswerFeedback>
  );
}

export type { NativeScrollEvent, NativeSyntheticEvent };

const styles = StyleSheet.create({
  specular: { position: 'absolute', top: 0, left: 18, right: 18, height: 1, zIndex: 2 },
  headerShade: {
    position: 'absolute', top: 0, left: 0, right: 0, height: 54, zIndex: 5,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 18 },
  backBtn: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: FONT_DISPLAY_X, fontSize: 28, letterSpacing: -0.5 },
  subtitle: { fontFamily: FONT_BODY, fontSize: 14, marginTop: 3, lineHeight: 20 },
  chip: {
    minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  primary: { minHeight: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  input: {
    minHeight: 54, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16,
    fontFamily: FONT_BODY, fontSize: 16,
  },
  fieldGlow: {
    position: 'absolute', top: -3, left: -3, right: -3, bottom: -3,
    borderRadius: 19, borderWidth: 2,
  },
  option: {
    minHeight: 52, borderRadius: 16, borderWidth: 1, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', gap: 10,
  },
  stateBox: { padding: 24, alignItems: 'center', gap: 8 },
  stateTitle: { fontFamily: FONT_DISPLAY, fontSize: 18, textAlign: 'center' },
  stateBody: { fontFamily: FONT_BODY, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
