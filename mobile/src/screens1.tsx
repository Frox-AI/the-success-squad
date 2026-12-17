import React, { useEffect, useRef, useState } from 'react';
import { Linking, Platform, StyleSheet, TextInput, View } from 'react-native';
import { Text } from './text';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BookOpen, Brain, Calculator, CalendarClock, ClipboardList, Download, Dumbbell, FileText,
  FlaskConical, Gamepad2, Globe2, GraduationCap, Languages, Layers, MonitorSmartphone,
  ChevronRight, NotebookPen, Palette, Radio, Sparkles, Sprout, Target, Timer, Trophy, UserRound,
  Users, Video, type LucideIcon,
} from 'lucide-react-native';
import { API_BASE, api, isStaff, type SiteBannerColour, type SiteFeatureKey, type User } from './api';
import { useSite } from './site';
import { useStore, type Tokens } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_DISPLAY_X,
  FONT_MED, FONT_SEMI, Glass, Press, PrimaryButton, QuestionCard, Rise, Screen, SectionTitle, Skeleton,
  subjectIcon, useFetch, useLayout, useSubjects,
} from './components';
import {
  AmbientBackground, AnimatedCounter, FloatLayer, SpringDots, colWidth, useMotionLevel,
} from './motion';
import {
  DailyChallengeCard, LibraryCard, ProgressSummaryCard, RecentRow, SearchBarButton,
} from './features';
import { HomeExtras, RoleBadge } from './social';
import { ExamCountdownCard, RevisionCard } from './exam';
import type { Nav } from './nav';

export { subjectIcon };
export const SUBJECT_ICONS: Record<string, LucideIcon> = {
  English: Languages, Mathematics: Calculator, EVS: Sprout, Science: FlaskConical,
  'Social Science': Globe2, Computer: MonitorSmartphone, 'Computer Science': MonitorSmartphone,
  Art: Palette, 'Physical Education': Dumbbell,
};

const GOALS = [
  'Score high in board exams', 'Understand concepts deeply',
  'Daily practice habit', 'Prepare for olympiads', 'Catch up on weak topics',
];

/* ---------------- Onboarding: parallax orb layers + spring dots ---------------- */
export function Onboarding({ done }: { done: () => void }) {
  const { t, profile, setProfile } = useStore();
  const insets = useSafeAreaInsets();
  const layout = useLayout();
  const level = useMotionLevel();
  const [step, setStep] = useState(0);
  const steps = [
    { icon: GraduationCap, title: 'Study that feels\nlike glass.', body: 'Books, practice, sample papers and games for CBSE Classes 1 to 10. Free, in English, made with Abhishek Sir.' },
    { icon: BookOpen, title: 'Which class\nare you in?', body: 'We will line up your subjects, books and papers for exactly your class.' },
    { icon: Target, title: 'What are you\nworking towards?', body: 'Pick a goal. You can change it any time in Settings.' },
    { icon: Sparkles, title: 'Your squad\nis ready.', body: 'One email account for the website and the app — same profile, bookmarks, notes and progress on both. Log in or sign up to enter.' },
  ];
  const s = steps[step];
  const Icon = s.icon;
  const orb = (
    <View style={styles.orbWrap}>
      <FloatLayer depth={0.6}>
        <View style={[styles.orb, { backgroundColor: t.glowMint, borderColor: t.border }]}>
          <FloatLayer depth={1.4}>
            <View style={[styles.orbInner, { backgroundColor: t.glassStrong, borderColor: t.border }]}>
              <Icon size={52} color={t.mint} strokeWidth={1.6} />
            </View>
          </FloatLayer>
        </View>
      </FloatLayer>
      <FloatLayer depth={2.2} style={styles.orbDotPos}>
        <View style={[styles.orbDot, { backgroundColor: t.coral }]} />
      </FloatLayer>
      <FloatLayer depth={1.8} style={styles.orbDot2Pos}>
        <View style={[styles.orbDot2, { backgroundColor: t.ice }]} />
      </FloatLayer>
      <FloatLayer depth={2.6} style={styles.orbDot3Pos}>
        <View style={[styles.orbDot3, { backgroundColor: t.mint }]} />
      </FloatLayer>
    </View>
  );
  const copy = (
    <View>
      <Text style={[styles.obTitle, { color: t.ink, fontSize: layout.desktop ? 48 : 38, lineHeight: layout.desktop ? 54 : 44 }]}>
        {s.title}
      </Text>
      <Text style={[styles.obBody, { color: t.muted }]}>{s.body}</Text>
      {step === 1 && (
        <View style={styles.wrapRow}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
            <Chip key={c} label={`Class ${c}`} active={profile.classLevel === c}
              onPress={() => setProfile({ classLevel: c })} />
          ))}
        </View>
      )}
      {step === 2 && (
        <View style={{ gap: 10 }}>
          {GOALS.map((g) => (
            <Press key={g} onPress={() => setProfile({ goal: g })} label={g} shine>
              <Glass strong={profile.goal === g} style={styles.goalRow}>
                <Target size={20} color={profile.goal === g ? t.mint : t.muted} />
                <Text style={{ fontFamily: FONT_MED, fontSize: 15, color: t.ink, flex: 1 }}>{g}</Text>
              </Glass>
            </Press>
          ))}
        </View>
      )}
    </View>
  );
  const body = layout.desktop ? (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 56 }}>
      <View style={{ flex: 1 }}>{orb}</View>
      <View style={{ flex: 1.2 }}>{copy}</View>
    </View>
  ) : (
    <View>{orb}{copy}</View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <AmbientBackground />
      <View style={{
        flex: 1, paddingTop: insets.top + 20, paddingHorizontal: 24,
        paddingBottom: insets.bottom + 24,
        maxWidth: layout.desktop ? 1020 : 560, width: '100%', alignSelf: 'center',
      }}>
        <View style={styles.obTop}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 15, color: t.ink }}>The Success Squad</Text>
          {step < 3 && (
            <Press onPress={done} label="Skip to log in">
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted, paddingVertical: 12 }}>Skip</Text>
            </Press>
          )}
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          {level === 'off' ? body : (
            <Animated.View key={step}
              entering={level === 'gentle'
                ? FadeInRight.duration(240)
                : FadeInRight.springify().damping(19).stiffness(175)}>
              {body}
            </Animated.View>
          )}
        </View>
        <View style={{ marginBottom: 20 }}>
          <SpringDots count={steps.length} active={step} color={t.mint} inactive={t.border} />
        </View>
        <PrimaryButton
          label={step === 3 ? 'Log in or sign up' : 'Continue'}
          onPress={() => (step === 3 ? done() : setStep(step + 1))}
        />
        {step > 0 && (
          <Press onPress={() => setStep(step - 1)} label="Back">
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted, textAlign: 'center', paddingVertical: 14 }}>Back</Text>
          </Press>
        )}
      </View>
    </View>
  );
}

/* ---------------- Auth (gate: login/signup required, no guest) ---------------- */
function OtpBoxes({ code, setCode }: { code: string; setCode: (c: string) => void }) {
  const { t } = useStore();
  const refs = useRef<(TextInput | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => code[i] ?? '');
  const change = (i: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (clean.length > 1) {
      // Paste: distribute across the boxes.
      const next = (code.slice(0, i) + clean).slice(0, 6);
      setCode(next);
      refs.current[Math.min(next.length, 5)]?.focus();
      return;
    }
    const arr = digits.slice();
    arr[i] = clean;
    setCode(arr.join(''));
    if (clean && i < 5) refs.current[i + 1]?.focus();
  };
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
      {digits.map((d, i) => (
        <TextInput
          key={i}
          ref={(r) => { refs.current[i] = r; }}
          value={d}
          onChangeText={(v) => change(i, v)}
          onKeyPress={(e) => {
            if (e.nativeEvent.key === 'Backspace' && !digits[i] && i > 0) {
              refs.current[i - 1]?.focus();
            }
          }}
          keyboardType="number-pad"
          maxLength={6}
          accessibilityLabel={`Code digit ${i + 1}`}
          placeholder="–"
          placeholderTextColor={t.faint}
          style={[styles.otpBox, {
            backgroundColor: t.input, color: t.ink,
            borderColor: d ? t.mint : t.border,
          }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]}
        />
      ))}
    </View>
  );
}

export function AuthScreen({ nav, gate }: { nav: Nav; gate?: boolean }) {
  const { t, profile, user, setSession } = useStore();
  const [tab, setTab] = useState<'password' | 'otp'>('password');
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState(profile.name);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [cls, setCls] = useState(profile.classLevel);
  const [adminClaimCode, setAdminClaimCode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [loading, setLoading] = useState(false);
  // OTP state
  const [otpEnabled, setOtpEnabled] = useState<boolean | null>(null);
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [otpNotice, setOtpNotice] = useState('');

  useEffect(() => {
    let live = true;
    api.authConfig()
      .then((r) => { if (live) setOtpEnabled(!!r.otpEnabled); })
      .catch(() => { if (live) setOtpEnabled(false); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setInterval(() => setResendIn((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [resendIn > 0]);

  if (user) {
    return (
      <Screen title="Your account" onBack={gate ? undefined : nav.pop}>
        <View style={styles.narrow}>
          <Glass strong style={styles.card}>
            <UserRound size={34} color={t.mint} />
            <Text style={[styles.cardTitle, { color: t.ink }]}>{user.name}</Text>
            <RoleBadge role={user.role} />
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
              {user.email} · Class {user.classLevel}
              {typeof user.xp === 'number' ? ` · ${user.xp} XP` : ''}
            </Text>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginTop: 6, textAlign: 'center', lineHeight: 19 }}>
              This same account works on the website and in the app.
              {isStaff(user) ? ' You have teacher/admin access — the Admin panel is in the menu.' : ''}
            </Text>
          </Glass>
          <View style={{ height: 14 }} />
          {isStaff(user) && (
            <>
              <PrimaryButton label="Open Admin panel"
                onPress={() => nav.push({ name: 'admin' })} />
              <View style={{ height: 10 }} />
            </>
          )}
          <PrimaryButton coral label="Log out" onPress={async () => {
            try { await api.logout(); } catch { /* local logout still applies */ }
            setSession(null, null);
            if (!gate) nav.pop();
          }} />
        </View>
      </Screen>
    );
  }

  const finish = (token: string, u: User) => {
    setSession(token, u);
    if (!gate) nav.pop();
  };
  const validEmail = () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrors({ email: 'Enter a valid email address.' });
      return false;
    }
    setErrors({});
    return true;
  };
  const submit = async () => {
    const e: Record<string, string> = {};
    if (mode === 'signup' && name.trim().length < 2) e.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) e.email = 'Enter a valid email address.';
    if (password.length < 8) e.password = 'Password must be at least 8 characters.';
    setErrors(e); setFormError('');
    if (Object.keys(e).length) return;
    setLoading(true);
    try {
      const r = mode === 'signup'
        ? await api.register({ name: name.trim(), email: email.trim(), password, classLevel: cls, adminClaimCode: adminClaimCode.trim() || undefined })
        : await api.login({ email: email.trim(), password });
      finish(r.token, r.user);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not sign in. Try again.');
    } finally { setLoading(false); }
  };
  const sendCode = async () => {
    setFormError(''); setOtpNotice('');
    if (!validEmail()) return;
    setLoading(true);
    try {
      await api.otpRequest(email.trim());
      setCodeSent(true);
      setCode('');
      setResendIn(60);
      setOtpNotice(`Code sent to ${email.trim()}. It expires soon — enter it below.`);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not send the code. Try again.');
    } finally { setLoading(false); }
  };
  const verifyCode = async () => {
    setFormError('');
    if (code.replace(/\D/g, '').length !== 6) {
      setFormError('Enter the full 6-digit code from your email.');
      return;
    }
    setLoading(true);
    try {
      const r = await api.otpVerify(email.trim(), code.replace(/\D/g, ''));
      finish(r.token, r.user);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'That code did not work. Try again.');
    } finally { setLoading(false); }
  };

  return (
    <Screen title={tab === 'otp' ? 'Log in with a code' : mode === 'login' ? 'Welcome back' : 'Join the squad'}
      subtitle="One account for the website and the app — same email, same profile, bookmarks, notes and progress everywhere."
      onBack={gate ? undefined : nav.pop}>
      <View style={styles.narrow}>
        <Glass style={{ padding: 20 }}>
          <View style={[styles.wrapRow, { marginBottom: 18 }]}>
            <Chip label="Password" active={tab === 'password'}
              onPress={() => { setTab('password'); setFormError(''); }} />
            <Chip label="Email OTP" active={tab === 'otp'}
              onPress={() => { setTab('otp'); setFormError(''); }} />
          </View>

          {tab === 'password' && (
            <>
              <View style={[styles.wrapRow, { marginBottom: 18 }]}>
                <Chip label="Log in" active={mode === 'login'} onPress={() => setMode('login')} />
                <Chip label="Sign up" active={mode === 'signup'} onPress={() => setMode('signup')} />
              </View>
              {mode === 'signup' && (
                <Field label="Your name" value={name} onChangeText={setName} error={errors.name}
                  placeholder="e.g. Aarav Sharma" autoCapitalize="words" />
              )}
              <Field label="Email" value={email} onChangeText={setEmail} error={errors.email}
                placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
              <Field label="Password" value={password} onChangeText={setPassword} error={errors.password}
                placeholder="At least 8 characters" secureTextEntry
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                returnKeyType="done" onSubmitEditing={submit} />
              {mode === 'signup' && (
                <>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 8 }}>Your class</Text>
                  <View style={[styles.wrapRow, { marginBottom: 16 }]}>
                    {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
                      <Chip key={c} label={`${c}`} active={cls === c} onPress={() => setCls(c)} />
                    ))}
                  </View>
                  <Field label="Teacher/admin code (only if given one)" value={adminClaimCode} onChangeText={setAdminClaimCode}
                    placeholder="Leave blank if you are a student" autoCapitalize="none" secureTextEntry />
                </>
              )}
              {formError ? (
                <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.danger, marginBottom: 12 }}>{formError}</Text>
              ) : null}
              <PrimaryButton label={mode === 'login' ? 'Log in' : 'Create account'}
                onPress={submit} loading={loading} />
            </>
          )}

          {tab === 'otp' && (
            <>
              {otpEnabled === false && (
                <Glass strong style={{ padding: 16, marginBottom: 16 }}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.coral }}>
                    Email OTP is not set up yet — use password login
                  </Text>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19, marginTop: 4 }}>
                    The teacher still needs to connect email sending on the server.
                    Your password account works as normal.
                  </Text>
                </Glass>
              )}
              <Field label="Email" value={email} onChangeText={setEmail} error={errors.email}
                placeholder="you@example.com" keyboardType="email-address"
                autoCapitalize="none" autoComplete="email" />
              <PrimaryButton
                label={codeSent ? 'Send a new code' : 'Send code'}
                onPress={sendCode} loading={loading}
                disabled={otpEnabled !== true || resendIn > 0} />
              {resendIn > 0 && (
                <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, textAlign: 'center', marginTop: 10 }}>
                  You can resend in {resendIn}s
                </Text>
              )}
              {otpNotice ? (
                <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.mint, marginTop: 12, lineHeight: 20 }}>
                  {otpNotice}
                </Text>
              ) : null}
              {codeSent && (
                <>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginTop: 18, marginBottom: 8 }}>
                    Enter the 6-digit code
                  </Text>
                  <OtpBoxes code={code} setCode={setCode} />
                  <PrimaryButton label="Verify & log in" onPress={verifyCode} loading={loading} />
                </>
              )}
              {formError ? (
                <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.danger, marginTop: 12 }}>{formError}</Text>
              ) : null}
            </>
          )}
        </Glass>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, textAlign: 'center', marginTop: 16, lineHeight: 19 }}>
          An account is required to use The Success Squad — it keeps your class,
          progress, assignments and community posts together on every device.
        </Text>
      </View>
    </Screen>
  );
}

/* ---------------- Install prompt (PWA) ---------------- */
interface InstallEvent extends Event { prompt: () => Promise<void> }
export function InstallButton() {
  const { t } = useStore();
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const handler = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);
  if (!evt) return null;
  return (
    <Press onPress={async () => { await evt.prompt(); setEvt(null); }} label="Install the app" shine>
      <Glass strong style={styles.installRow}>
        <Download size={22} color={t.mint} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>Install the app</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>Add Success Squad to your home screen.</Text>
        </View>
      </Glass>
    </Press>
  );
}


/* ---- Owner website controls on Home: banner + custom sections ----
   Colours map onto the liquid-glass palette (mint/coral/ice tokens;
   teal/violet are theme-adjacent accents). No yellow, ever. */
const bannerAccent = (colour: SiteBannerColour, t: Tokens): string => {
  switch (colour) {
    case 'coral': return t.coral;
    case 'ice': return t.ice;
    case 'violet': return t.dark ? '#9B8CFF' : '#6D5BD0';
    case 'teal': return t.dark ? '#2AB7A9' : '#0E7C86';
    case 'mint':
    default: return t.mint;
  }
};
const openExternal = (link: string) => {
  const url = link.trim();
  if (!url) return;
  // Owner links may be site-relative ("/papers"); native Linking needs absolute.
  const absolute = url.startsWith('/') ? `${API_BASE}${url}` : url;
  Linking.openURL(absolute).catch(() => { /* dead link: stay in app */ });
};

function SiteHomeBlocks() {
  const { t } = useStore();
  const { config } = useSite();
  const { banner } = config;
  const sections = config.customSections.filter(
    (s) => s.title.trim() || s.text.trim());
  const showBanner = banner.enabled && (banner.title.trim() || banner.text.trim());
  if (!showBanner && sections.length === 0) return null;
  const accent = bannerAccent(banner.colour, t);
  const bannerCard = (
    <Glass strong style={[styles.siteBanner, { borderColor: accent }]}>
      <View style={[styles.siteBannerBar, { backgroundColor: accent }]} />
      <View style={{ flex: 1 }}>
        {banner.title.trim() ? (
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: t.ink }}>
            {banner.title.trim()}
          </Text>
        ) : null}
        {banner.text.trim() ? (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20, marginTop: 3 }}>
            {banner.text.trim()}
          </Text>
        ) : null}
      </View>
      {banner.link.trim() ? <ChevronRight size={22} color={accent} /> : null}
    </Glass>
  );
  return (
    <View>
      {showBanner && (
        <Rise index={1}>
          {banner.link.trim() ? (
            <Press onPress={() => openExternal(banner.link)}
              label={banner.title.trim() || 'Open banner link'} role="link" shine>
              {bannerCard}
            </Press>
          ) : bannerCard}
        </Rise>
      )}
      {sections.map((section, i) => (
        <Rise key={section.id || i} index={i + 1}>
          <Glass style={styles.siteSection}>
            {section.title.trim() ? (
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>
                {section.title.trim()}
              </Text>
            ) : null}
            {section.text.trim() ? (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
                {section.text.trim()}
              </Text>
            ) : null}
            {section.buttonText.trim() ? (
              <Press onPress={() => openExternal(section.buttonLink)}
                disabled={!section.buttonLink.trim()}
                label={section.buttonText.trim()} role="link" shine>
                <View style={[styles.siteSectionBtn, {
                  backgroundColor: t.mint,
                  opacity: section.buttonLink.trim() ? 1 : 0.45,
                }]}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.onAccent }}>
                    {section.buttonText.trim()}
                  </Text>
                  <ChevronRight size={17} color={t.onAccent} />
                </View>
              </Press>
            ) : null}
          </Glass>
        </Rise>
      ))}
    </View>
  );
}

/* ---------------- Home: dashboard grid on wide screens ---------------- */
export function HomeScreen({ nav }: { nav: Nav }) {
  const { t, profile, user, lastSubject, setLastSubject } = useStore();
  const { config } = useSite();
  const layout = useLayout();
  const health = useFetch(() => api.health(), []);
  const name = (user?.name || profile.name || 'Student').split(' ')[0];
  const subjects = useSubjects(profile.classLevel);
  const stats: [string, number | undefined][] = [
    ['Practice questions', health.data?.questions],
    ['Sample papers', health.data?.papers],
    ['Books', health.data?.books],
  ];

  const main = (
    <>
      <HomeExtras nav={nav} />
      <Rise index={1}><SearchBarButton nav={nav} /></Rise>
      <Rise index={2}><InstallButton /></Rise>
      <Rise index={3}>
        <Press onPress={() => nav.push({ name: 'subject', subject: lastSubject })}
          label={`Continue ${lastSubject}`} shine tilt>
          <Glass strong style={styles.continueCard}>
            <View style={[styles.iconBadge, { backgroundColor: t.chip, borderColor: t.border }]}>
              {React.createElement(subjectIcon(lastSubject), { size: 28, color: t.mint })}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>Continue learning</Text>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>{lastSubject}</Text>
            </View>
            <Trophy size={24} color={t.coral} />
          </Glass>
        </Press>
      </Rise>
      {!layout.desktop && (
        <>
          <Rise index={4}><DailyChallengeCard nav={nav} /></Rise>
          <Rise index={5}><ExamCountdownCard nav={nav} /></Rise>
          <Rise index={6}><RevisionCard nav={nav} /></Rise>
          <Rise index={7}><ProgressSummaryCard nav={nav} /></Rise>
        </>
      )}
      <SectionTitle>Your subjects</SectionTitle>
      <View style={styles.tileGrid}>
        {subjects.map((s, i) => (
          <Rise key={s} index={i} style={{ width: colWidth(layout.desktop ? 3 : layout.tileCols) }}>
            <Press onPress={() => { setLastSubject(s); nav.push({ name: 'subject', subject: s }); }}
              label={s} shine tilt>
              <Glass style={styles.tile}>
                {React.createElement(subjectIcon(s), { size: 26, color: i % 3 === 1 ? t.coral : i % 3 === 2 ? t.ice : t.mint })}
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>{s}</Text>
              </Glass>
            </Press>
          </Rise>
        ))}
      </View>
      <SectionTitle>Jump in</SectionTitle>
      <View style={styles.tileGrid}>
        {([
          ['Videos', Video, () => nav.push({ name: 'videos' }), 'videos'],
          ['Live classes', Radio, () => nav.push({ name: 'live' }), 'live'],
          ['Community', Users, () => nav.push({ name: 'community' }), 'community'],
          ['Assignments', ClipboardList, () => nav.push({ name: 'assignments' })],
          ['Timetable', CalendarClock, () => nav.push({ name: 'timetable' })],
          ['Leaderboard', Trophy, () => nav.push({ name: 'leaderboard' })],
          ['Sample papers', FileText, () => nav.push({ name: 'papers' }), 'papers'],
          ['Previous-year papers', Timer, () => nav.push({ name: 'paperMode' }), 'papers'],
          ['Revision', Target, () => nav.push({ name: 'revision' })],
          ['Exam countdown', CalendarClock, () => nav.push({ name: 'examPlan' })],
          ['Mock test', Timer, () => nav.push({ name: 'mock' })],
          ['Flashcards', Layers, () => nav.push({ name: 'flashcards' })],
          ['Games', Gamepad2, () => nav.push({ name: 'games' }), 'games'],
          ['Notes', NotebookPen, () => nav.push({ name: 'notes' })],
          ['Tutor demo', Brain, () => nav.push({ name: 'tutor' })],
        ] as [string, LucideIcon, () => void, SiteFeatureKey?][]).filter(
          ([, , , feature]) => !feature || config.features[feature],
        ).map(([label, Icon, go], i) => (
          <Rise key={label} index={i} style={{ width: colWidth(layout.desktop ? 3 : layout.tileCols) }}>
            <Press onPress={go} label={label} shine tilt>
              <Glass style={styles.tile}>
                <Icon size={26} color={t.coral} />
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>{label}</Text>
              </Glass>
            </Press>
          </Rise>
        ))}
      </View>
      <RecentRow nav={nav} />
    </>
  );

  const rail = (
    <>
      <Rise index={2}><DailyChallengeCard nav={nav} /></Rise>
      <Rise index={3}><ExamCountdownCard nav={nav} /></Rise>
      <Rise index={4}><RevisionCard nav={nav} /></Rise>
      <Rise index={5}><ProgressSummaryCard nav={nav} /></Rise>
      <Rise index={6}><LibraryCard nav={nav} /></Rise>
      <Rise index={7}>
        <Glass style={{ padding: 18, gap: 14 }}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink }}>The library, live</Text>
          {stats.map(([label, value]) => (
            <View key={label} style={styles.statLine}>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>{label}</Text>
              {value === undefined
                ? <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: t.faint }}>—</Text>
                : <AnimatedCounter value={value}
                    style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: t.ink }} />}
            </View>
          ))}
          {health.error ? (
            <Press onPress={health.retry} label="Retry loading live counts">
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: t.coral, paddingVertical: 6 }}>
                Live counts unavailable — tap to retry. ({health.error})
              </Text>
            </Press>
          ) : null}
        </Glass>
      </Rise>
    </>
  );

  return (
    <Screen onRefresh={health.refresh} refreshing={health.refreshing}>
      <Rise index={0}>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
          Class {profile.classLevel} · {profile.goal}
        </Text>
        <Text style={[styles.greeting, { color: t.ink, fontSize: layout.desktop ? 46 : 36 }]}>
          Ready, {name}?
        </Text>
      </Rise>
      <SiteHomeBlocks />
      {!layout.desktop && (
        <Rise index={1}>
          <View style={styles.statRow}>
            {stats.map(([label, value]) => (
              <Glass key={label} style={styles.statCard}>
                {value === undefined
                  ? <Text style={{ fontFamily: FONT_DISPLAY_X, fontSize: 20, color: t.faint }}>—</Text>
                  : <AnimatedCounter value={value}
                      style={{ fontFamily: FONT_DISPLAY_X, fontSize: 20, color: t.ink }} />}
                <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>{label}</Text>
              </Glass>
            ))}
          </View>
          {health.error ? (
            <Press onPress={health.retry} label="Retry loading live counts">
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.coral, marginTop: 8, paddingVertical: 6 }}>
                Live counts unavailable — tap to retry. ({health.error})
              </Text>
            </Press>
          ) : null}
          <View style={{ height: 14 }} />
        </Rise>
      )}
      {layout.desktop ? (
        <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
          <View style={{ flex: 1.9 }}>{main}</View>
          <View style={{ flex: 1 }}>{rail}</View>
        </View>
      ) : main}
    </Screen>
  );
}

/* ---------------- Learn + Subject ---------------- */
export function LearnScreen({ nav }: { nav: Nav }) {
  const { t, profile, setLastSubject } = useStore();
  const layout = useLayout();
  const chapters = useFetch(() => api.chapters(profile.classLevel), [profile.classLevel]);
  const subjects = useSubjects(profile.classLevel);
  return (
    <Screen title="Learn" subtitle={`Class ${profile.classLevel} chapters, subject by subject.`}
      onRefresh={chapters.refresh} refreshing={chapters.refreshing}>
      {chapters.loading && <><Skeleton /><Skeleton /><Skeleton /></>}
      {chapters.error && <ErrorState message={chapters.error} onRetry={chapters.retry} />}
      {!chapters.loading && !chapters.error && (
        <View style={styles.tileGrid}>
          {subjects.map((s, i) => {
            const count = chapters.data?.filter((c) => c.subject === s).length ?? 0;
            return (
              <Rise key={s} index={i}
                style={{ width: layout.mobile ? '100%' : colWidth(layout.desktop ? 3 : 2) }}>
                <Press onPress={() => { setLastSubject(s); nav.push({ name: 'subject', subject: s }); }}
                  label={s} shine tilt>
                  <Glass style={styles.rowCard}>
                    <View style={[styles.iconBadge, { backgroundColor: t.chip, borderColor: t.border }]}>
                      {React.createElement(subjectIcon(s), { size: 24, color: t.mint })}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>{s}</Text>
                      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
                        {count > 0 ? `${count} chapter${count === 1 ? '' : 's'} ready` : 'Books and practice ready'}
                      </Text>
                    </View>
                  </Glass>
                </Press>
              </Rise>
            );
          })}
        </View>
      )}
    </Screen>
  );
}

export function SubjectScreen({ nav, subject }: { nav: Nav; subject: string }) {
  const { t, profile, setLastSubject } = useStore();
  const layout = useLayout();
  const cls = profile.classLevel;
  const chapters = useFetch(() => api.chapters(cls, subject), [cls, subject]);
  const books = useFetch(() => api.books(cls, subject, 10), [cls, subject]);
  const questions = useFetch(
    () => api.questions({ class: cls, subject, per: 5 }), [cls, subject]);
  const papers = useFetch(
    () => api.papers({ class: cls, subject, per: 5 }), [cls, subject]);
  const linkRow = (label: string, body: string, go: () => void) => (
    <Press key={label} onPress={go} label={label} shine>
      <Glass style={[styles.rowCard, { marginBottom: 10 }]}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>{label}</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>{body}</Text>
        </View>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.mint }}>→</Text>
      </Glass>
    </Press>
  );
  return (
    <Screen title={subject} subtitle={`Class ${cls} · chapters, books, practice and papers`}
      onBack={nav.pop} onRefresh={chapters.refresh} refreshing={chapters.refreshing}>
      <View style={styles.wrapRow}>
        <Chip label="Books" onPress={() => { setLastSubject(subject); nav.goTab('books'); }} />
        <Chip label="Practice" onPress={() => { setLastSubject(subject); nav.goTab('practice'); }} />
        <Chip label="Flashcards" onPress={() => nav.push({ name: 'flashcards' })} />
        <Chip label="Sample papers" onPress={() => nav.push({ name: 'papers' })} />
        <Chip label="Previous-year papers" onPress={() => nav.push({ name: 'paperMode' })} />
        <Chip label="Revision" onPress={() => nav.push({ name: 'revision' })} />
        <Chip label="Exam countdown" onPress={() => nav.push({ name: 'examPlan' })} />
        <Chip label="Notes" onPress={() => nav.push({ name: 'notes', subject })} />
      </View>

      <SectionTitle>Chapters</SectionTitle>
      {chapters.loading && <><Skeleton /><Skeleton /></>}
      {chapters.error && <ErrorState message={chapters.error} onRetry={chapters.retry} />}
      {!chapters.loading && !chapters.error && (chapters.data?.length ?? 0) === 0 && (
        <EmptyState title="No chapter list for this subject yet"
          body={`Class ${cls} ${subject} has no published chapter list in the curriculum data. Its books and practice below are still ready.`} />
      )}
      <View style={styles.tileGrid}>
        {chapters.data?.map((c, i) => (
          <Rise key={`${c.bookTitle ?? ''}-${c.n ?? i}-${c.title}`} index={i % 10}
            style={{ width: layout.mobile ? '100%' : colWidth(layout.desktop ? 3 : 2) }}>
            <Glass style={[styles.card, { alignItems: 'flex-start', height: '100%' }]}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.coral }}>
                {c.n ? `Chapter ${c.n}` : 'Chapter'}{c.bookTitle ? ` · ${c.bookTitle}` : ''}
              </Text>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink }}>{c.title}</Text>
              {c.topics.map((topic) => (
                <Text key={topic} style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
                  · {topic}
                </Text>
              ))}
              <Press onPress={() => nav.push({ name: 'notes', subject, chapter: c.title })}
                label={`Revision notes for ${c.title}`}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.mint, paddingTop: 8 }}>
                  Revision notes & flashcards →
                </Text>
              </Press>
              <Press onPress={() => nav.push({ name: 'notes', subject, chapter: c.title })}
                label={`My notes for ${c.title}`}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.muted, paddingVertical: 8 }}>
                  My notes for this chapter →
                </Text>
              </Press>
            </Glass>
          </Rise>
        ))}
      </View>

      <SectionTitle>Books for this subject</SectionTitle>
      {books.loading && <Skeleton />}
      {books.error && <ErrorState message={books.error} onRetry={books.retry} />}
      {!books.loading && !books.error && (books.data?.books.length ?? 0) === 0 && (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
          No Class {cls} {subject} books are on the shelf yet.
        </Text>
      )}
      {books.data?.books.slice(0, 5).map((b) => linkRow(
        b.title,
        [b.author, b.source].filter(Boolean).join(' · ') || `Class ${cls} ${subject}`,
        () => nav.push({ name: 'book', book: b })))}
      {(books.data?.books.length ?? 0) > 5 && linkRow(
        `All ${books.data?.books.length} books`,
        `The full Class ${cls} ${subject} shelf`,
        () => { setLastSubject(subject); nav.goTab('books'); })}

      <SectionTitle>Practice questions</SectionTitle>
      {questions.loading && <Skeleton />}
      {questions.error && <ErrorState message={questions.error} onRetry={questions.retry} />}
      {!questions.loading && !questions.error && (questions.data?.items.length ?? 0) === 0 && (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
          No Class {cls} {subject} questions in the bank yet — try the mock test or
          flashcards for mixed practice.
        </Text>
      )}
      {questions.data?.items.slice(0, 3).map((q) => (
        <View key={q.id} style={{ marginBottom: 12 }}>
          <QuestionCard q={q} />
        </View>
      ))}
      {(questions.data?.total ?? 0) > 0 && linkRow(
        'More practice',
        `${questions.data?.total} Class ${cls} ${subject} questions in the bank`,
        () => { setLastSubject(subject); nav.goTab('practice'); })}

      <SectionTitle>Sample papers</SectionTitle>
      {papers.loading && <Skeleton />}
      {papers.error && <ErrorState message={papers.error} onRetry={papers.retry} />}
      {!papers.loading && !papers.error && (papers.data?.items.length ?? 0) === 0 && (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted }}>
          No Class {cls} {subject} papers matched. The papers list has every subject.
        </Text>
      )}
      {papers.data?.items.slice(0, 5).map((paper) => linkRow(
        paper.title,
        [paper.year, paper.type, paper.source].filter(Boolean).join(' · '),
        () => nav.push({
          name: 'reader', title: paper.title, url: paper.url, kind: 'paper',
          source: paper.source,
        })))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  narrow: { maxWidth: 520, width: '100%', alignSelf: 'center' },
  otpBox: {
    flex: 1, minHeight: 58, borderRadius: 14, borderWidth: 1,
    textAlign: 'center', fontFamily: FONT_DISPLAY, fontSize: 22,
  },
  obTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  orbWrap: { alignItems: 'center', marginBottom: 34, width: 260, alignSelf: 'center' },
  orb: {
    width: 190, height: 190, borderRadius: 95, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  orbInner: {
    width: 128, height: 128, borderRadius: 64, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  orbDotPos: { position: 'absolute', top: 22, right: '28%' },
  orbDot: { width: 16, height: 16, borderRadius: 8 },
  orbDot2Pos: { position: 'absolute', bottom: 30, left: '30%' },
  orbDot2: { width: 11, height: 11, borderRadius: 6 },
  orbDot3Pos: { position: 'absolute', top: 44, left: '24%' },
  orbDot3: { width: 8, height: 8, borderRadius: 4 },
  obTitle: { fontFamily: FONT_DISPLAY_X, fontSize: 38, lineHeight: 44, letterSpacing: -0.8, marginBottom: 14 },
  obBody: { fontFamily: FONT_BODY, fontSize: 16, lineHeight: 24, marginBottom: 26 },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  card: { padding: 22, alignItems: 'center', gap: 8 },
  cardTitle: { fontFamily: FONT_DISPLAY, fontSize: 22 },
  greeting: { fontFamily: FONT_DISPLAY_X, fontSize: 36, letterSpacing: -0.8, marginTop: 4, marginBottom: 18 },
  installRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginBottom: 14 },
  continueCard: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 20, marginBottom: 14 },
  iconBadge: {
    width: 56, height: 56, borderRadius: 19, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  statRow: { flexDirection: 'row', gap: 10 },
  statCard: { flex: 1, padding: 14, gap: 3 },
  statLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { padding: 18, gap: 12, minHeight: 104, justifyContent: 'center' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16, marginBottom: 12 },
  siteBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    padding: 18, marginBottom: 14,
  },
  siteBannerBar: { width: 5, alignSelf: 'stretch', borderRadius: 3 },
  siteSection: { padding: 20, gap: 8, marginBottom: 14, alignItems: 'flex-start' },
  siteSectionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 46,
    paddingHorizontal: 18, borderRadius: 14, justifyContent: 'center', marginTop: 4,
  },
});
