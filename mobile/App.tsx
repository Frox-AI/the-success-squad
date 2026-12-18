import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, Text as RNText, View } from 'react-native';
import { Text } from './src/text';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Sora_700Bold, Sora_800ExtraBold } from '@expo-google-fonts/sora';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Bell, BookOpen, Brain, CalendarClock, CalendarDays, ClipboardList, FileText, Gamepad2,
  GraduationCap, Home, Layers, LayoutGrid, Library, NotebookPen, PencilLine, Radio,
  Crosshair, Search, Settings as SettingsIcon, ShieldCheck, Sparkles, Timer, TrendingUp, Trophy,
  UserRound, Users, Video, type LucideIcon,
} from 'lucide-react-native';
import { StoreProvider, useStore } from './src/theme';
import { FONT_DISPLAY, FONT_MED, FONT_SEMI, Glass } from './src/components';
import {
  AmbientBackground, Bounce, Press, ScreenTransition, useLayout, useMotionLevel,
} from './src/motion';
import type { Nav, Route, Tab } from './src/nav';
import { AuthScreen, HomeScreen, LearnScreen, Onboarding, SubjectScreen } from './src/screens1';
import { BookScreen, BooksScreen, PapersScreen, PracticeScreen } from './src/screens2';
import { GamesScreen, MockScreen, MoreScreen, SettingsScreen, TutorScreen } from './src/screens3';
import {
  DailyChallengeScreen, DownloadsScreen, FlashcardsScreen, LibraryScreen,
  NotesScreen, ProgressScreen, ReaderScreen, SearchScreen,
} from './src/features';
import {
  AssignmentsScreen, CommunityScreen, LeaderboardScreen, LiveRoomScreen, LiveScreen,
  NotificationBell, NotificationsScreen, TimetableScreen, VideosScreen,
} from './src/social';
import { AdminScreen } from './src/admin';
import {
  CalculatorsScreen, ConverterScreen, DictionaryScreen, FocusScreen,
  FormulasScreen, PlannerScreen, ToolsScreen,
} from './src/tools';
import {
  AccessibilityScreen, BadgesScreen, CertificatesScreen, DoubtsScreen,
  EventsScreen, GeoQuizScreen, HelpScreen, LockScreen, OfflineScreen,
  ParentScreen, PeriodicScreen, PollsScreen, TypingScreen,
} from './src/tools2';
import { isStaff, type SiteFeatureKey, type SiteFeatures } from './src/api';
import { SiteProvider, useSite } from './src/site';
import { ExamPlanScreen, PaperModeScreen, RevisionScreen } from './src/exam';

const TABS: { id: Tab; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'learn', label: 'Learn', icon: GraduationCap },
  { id: 'books', label: 'Books', icon: BookOpen },
  { id: 'practice', label: 'Practice', icon: PencilLine },
  { id: 'more', label: 'More', icon: LayoutGrid },
];

interface NavItem {
  label: string; icon: LucideIcon;
  tab?: Tab; route?: Route;
  /** stack route names that light this item up */
  match?: string[];
  /** owner feature flag (site-config) that must be on to show this item */
  feature?: SiteFeatureKey;
}
const navItems = (staff: boolean, features: SiteFeatures): NavItem[] => ([
  { label: 'Home', icon: Home, tab: 'home' },
  { label: 'Videos', icon: Video, route: { name: 'videos' }, match: ['videos'], feature: 'videos' },
  { label: 'Live classes', icon: Radio, route: { name: 'live' }, match: ['live', 'liveRoom'], feature: 'live' },
  { label: 'Community', icon: Users, route: { name: 'community' }, match: ['community'], feature: 'community' },
  { label: 'Assignments', icon: ClipboardList, route: { name: 'assignments' }, match: ['assignments'] },
  { label: 'Timetable', icon: CalendarClock, route: { name: 'timetable' }, match: ['timetable'] },
  { label: 'Leaderboard', icon: Trophy, route: { name: 'leaderboard' }, match: ['leaderboard'] },
  { label: 'More tools', icon: Sparkles, route: { name: 'tools' },
    match: ['tools', 'planner', 'focus', 'formulas', 'dictionary', 'calculators',
      'converter', 'periodic', 'geoQuiz', 'typing', 'certificates', 'badges',
      'parent', 'doubts', 'polls', 'events', 'offline', 'accessibility', 'help'], feature: 'tools' },
  { label: 'Search', icon: Search, route: { name: 'search' }, match: ['search'] },
  { label: 'Learn', icon: GraduationCap, tab: 'learn', match: ['subject'] },
  { label: 'Books', icon: BookOpen, tab: 'books', match: ['book'], feature: 'books' },
  { label: 'Sample papers', icon: FileText, route: { name: 'papers' }, match: ['papers'], feature: 'papers' },
  { label: 'Previous-year papers', icon: Timer, route: { name: 'paperMode' }, match: ['paperMode'], feature: 'papers' },
  { label: 'Revision', icon: Crosshair, route: { name: 'revision' }, match: ['revision'] },
  { label: 'Exam countdown', icon: CalendarClock, route: { name: 'examPlan' }, match: ['examPlan'] },
  { label: 'Practice', icon: PencilLine, tab: 'practice' },
  { label: 'Daily challenge', icon: CalendarDays, route: { name: 'daily' }, match: ['daily'] },
  { label: 'Flashcards', icon: Layers, route: { name: 'flashcards' }, match: ['flashcards'] },
  { label: 'Mock test', icon: Timer, route: { name: 'mock' }, match: ['mock'] },
  { label: 'Progress', icon: TrendingUp, route: { name: 'progress' }, match: ['progress'] },
  { label: 'My library', icon: Library, route: { name: 'library' }, match: ['library', 'downloads'] },
  { label: 'Notes', icon: NotebookPen, route: { name: 'notes' }, match: ['notes'] },
  { label: 'Games', icon: Gamepad2, route: { name: 'games' }, match: ['games'], feature: 'games' },
  { label: 'AI Tutor', icon: Brain, route: { name: 'tutor' }, match: ['tutor'] },
  ...(staff
    ? [{ label: 'Admin panel', icon: ShieldCheck, route: { name: 'admin' } as Route, match: ['admin'] }]
    : []),
  { label: 'Settings', icon: SettingsIcon, route: { name: 'settings' }, match: ['settings'] },
] as NavItem[]).filter((item) => !item.feature || features[item.feature]);

/** Floating glass tab bar (mobile); pill indicator springs + morphs. */
function TabBar({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const { t } = useStore();
  const { config } = useSite();
  // Owner controls can hide Books; indicator math follows the live list.
  const tabs = TABS.filter((x) => x.id !== 'books' || config.features.books);
  const level = useMotionLevel();
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const index = tabs.findIndex((x) => x.id === tab);
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const slot = width > 0 && tabs.length > 0 ? (width - 16) / tabs.length : 0;
  useEffect(() => {
    const target = 8 + Math.max(0, index) * slot;
    if (level === 'off') { x.value = target; w.value = slot; return; }
    x.value = withSpring(target, { damping: 19, stiffness: 260 });
    w.value = withSpring(slot, { damping: 19, stiffness: 260 });
  }, [index, slot, level, x, w]);
  const indicator = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }], width: w.value,
  }));
  return (
    <View style={[styles.tabWrap, { bottom: Math.max(insets.bottom, 12) }]}>
      <Glass strong style={styles.tabBar}>
        <View style={{ flexDirection: 'row' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          {slot > 0 && index >= 0 && (
            <Animated.View style={[styles.indicator, indicator, {
              backgroundColor: t.chip, borderColor: t.border,
            }]} />
          )}
          {tabs.map(({ id, label, icon: Icon }) => {
            const active = id === tab;
            return (
              <Pressable key={id} onPress={() => setTab(id)} accessibilityRole="tab"
                accessibilityLabel={label} accessibilityState={{ selected: active }}
                style={({ pressed }) => [styles.tabBtn, pressed ? { opacity: 0.75 } : null]}>
                <Bounce active={active}>
                  <Icon size={23} color={active ? t.mint : t.muted} strokeWidth={active ? 2.4 : 2} />
                </Bounce>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 11, color: active ? t.ink : t.muted }}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Glass>
    </View>
  );
}

function NavRow({ item, active, onPress, compact }: {
  item: NavItem; active: boolean; onPress: () => void; compact?: boolean;
}) {
  const { t } = useStore();
  const Icon = item.icon;
  return (
    <Press onPress={onPress} label={item.label} selected={active} role="tab">
      <View style={[
        compact ? styles.topItem : styles.sideItem,
        active ? { backgroundColor: t.chip, borderColor: t.border } : { borderColor: 'transparent' },
      ]}>
        <Bounce active={active}>
          <Icon size={compact ? 19 : 21} color={active ? t.mint : t.muted}
            strokeWidth={active ? 2.4 : 2} />
        </Bounce>
        <Text style={{
          fontFamily: FONT_SEMI, fontSize: compact ? 13 : 14,
          color: active ? t.ink : t.muted,
        }}>
          {item.label}
        </Text>
        {!compact && active && <View style={[styles.activeDot, { backgroundColor: t.mint }]} />}
      </View>
    </Press>
  );
}

/** Desktop glass sidebar (>=900, incl. Chrome Desktop-site ~980px). */
function navIsActive(
  item: NavItem, tab: Tab, topName?: string, readerKind?: 'paper' | 'book',
) {
  if (!topName) return item.tab === tab;
  // Reading a book lights Books; reading a paper lights Sample papers.
  if (topName === 'reader') {
    return readerKind === 'book' ? item.tab === 'books' : item.label === 'Sample papers';
  }
  return item.match?.includes(topName) ?? false;
}

function Sidebar({ tab, topName, readerKind, go }: {
  tab: Tab; topName?: string; readerKind?: 'paper' | 'book';
  go: (item: NavItem) => void;
}) {
  const { t, profile, user } = useStore();
  const { config } = useSite();
  const layout = useLayout();
  const items = navItems(isStaff(user), config.features);
  const isActive = (item: NavItem) => navIsActive(item, tab, topName, readerKind);
  return (
    <View style={[styles.sidebarWrap, layout.width >= 1600 ? { width: 292 } : layout.width < 1100 ? { width: 228, padding: 12, paddingRight: 2 } : null]}>
      <Glass strong style={styles.sidebar}>
        <View style={{
          paddingHorizontal: 10, paddingTop: 6, paddingBottom: 14,
          flexDirection: 'row', alignItems: 'flex-start', gap: 8,
        }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink, lineHeight: 24 }}>
              The Success{'\n'}Squad
            </Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted, marginTop: 4 }}>
              with Abhishek Sir · Classes 1–10
            </Text>
          </View>
          <NotificationBell compact
            onPress={() => go({ label: 'Notifications', icon: Bell, route: { name: 'notifications' } })} />
        </View>
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }}>
          {items.map((item) => (
            <NavRow key={item.label} item={item} active={isActive(item)}
              onPress={() => go(item)} />
          ))}
        </ScrollView>
        <Press onPress={() => go({ label: 'Account', icon: UserRound, route: { name: 'auth' } })}
          label="Your account" shine>
          <View style={[styles.profileCard, { backgroundColor: t.chip, borderColor: t.border }]}>
            <View style={[styles.avatar, { backgroundColor: t.mint }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.onAccent }}>
                {(user?.name || profile.name || 'S').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.ink }}>
                {user?.name || profile.name || 'Student'}
              </Text>
              <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted }}>
                Class {profile.classLevel}{user?.role && user.role !== 'student' ? ` · ${user.role}` : ''}
              </Text>
            </View>
          </View>
        </Press>
      </Glass>
    </View>
  );
}

/** Tablet topbar (768–1023): brand + scrolling glass nav. */
function TopBar({ tab, topName, readerKind, go }: {
  tab: Tab; topName?: string; readerKind?: 'paper' | 'book';
  go: (item: NavItem) => void;
}) {
  const { t, user } = useStore();
  const { config } = useSite();
  const items = navItems(isStaff(user), config.features);
  const isActive = (item: NavItem) => navIsActive(item, tab, topName, readerKind);
  return (
    <View style={styles.topWrap}>
      <Glass strong style={styles.topBar}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink, marginRight: 6 }}>
          Success Squad
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 4, alignItems: 'center' }}>
          {items.map((item) => (
            <NavRow key={item.label} item={item} compact active={isActive(item)}
              onPress={() => go(item)} />
          ))}
        </ScrollView>
        <NotificationBell compact
          onPress={() => go({ label: 'Notifications', icon: Bell, route: { name: 'notifications' } })} />
      </Glass>
    </View>
  );
}

function Shell() {
  const { t, ready, onboarded, setOnboarded, user, pinHash } = useStore();
  const { config } = useSite();
  const [locked, setLocked] = useState(false);
  const lockInitRef = React.useRef(false);
  useEffect(() => {
    if (!ready) return;
    // Lock on app start (once session/settings are restored) and on resume.
    if (!lockInitRef.current) {
      lockInitRef.current = true;
      if (pinHash) setLocked(true);
    }
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background' && pinHash) setLocked(true);
    });
    return () => sub.remove();
  }, [ready, pinHash]);
  const layout = useLayout();
  const [tab, setTab] = useState<Tab>('home');
  const [stack, setStack] = useState<Route[]>([]);
  const nav: Nav = {
    push: (r) => setStack((s) => [...s, r]),
    pop: () => setStack((s) => s.slice(0, -1)),
    goTab: (next) => { setStack([]); setTab(next); },
  };
  useEffect(() => {
    if (!user) { setStack([]); setTab('home'); }
  }, [user]);
  useEffect(() => {
    if (!config.features.books && tab === 'books') setTab('home');
  }, [config.features.books, tab]);
  const go = (item: NavItem) => {
    if (item.tab) nav.goTab(item.tab);
    else if (item.route) setStack([item.route]);
  };

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    // PWA: manifest + service worker (also injected into dist/index.html at export).
    const head = document.head;
    if (!head.querySelector('link[rel="manifest"]')) {
      const link = document.createElement('link');
      link.rel = 'manifest'; link.href = 'manifest.json';
      head.appendChild(link);
      const meta = document.createElement('meta');
      meta.name = 'theme-color'; meta.content = '#061214';
      head.appendChild(meta);
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline cache is progressive */ });
    }
    // Cmd/Ctrl+K opens global search, like a real website.
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setStack((s) => (s[s.length - 1]?.name === 'search' ? s : [...s, { name: 'search' }]));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!ready) return <LoadingScreen />;
  if (locked && pinHash) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        <AmbientBackground />
        <LockScreen onUnlock={() => setLocked(false)} />
      </View>
    );
  }
  if (!onboarded) {
    return <Onboarding done={() => setOnboarded(true)} />;
  }
  // AUTH GATE: an account is required. Unauthenticated state (including
  // after logout and any deep stack) always shows login — no guest entry.
  if (!user) {
    return (
      <View style={{ flex: 1, backgroundColor: t.bg }}>
        <StatusBar style={t.dark ? 'light' : 'dark'} />
        <AmbientBackground />
        <AuthScreen nav={nav} gate />
      </View>
    );
  }

  const top = stack[stack.length - 1];
  let screen: React.ReactNode;
  if (top) {
    switch (top.name) {
      case 'auth': screen = <AuthScreen nav={nav} />; break;
      case 'subject': screen = <SubjectScreen nav={nav} subject={top.subject} />; break;
      case 'book': screen = <BookScreen nav={nav} book={top.book} />; break;
      case 'reader':
        screen = (
          <ReaderScreen nav={nav} title={top.title} url={top.url}
            kind={top.kind} source={top.source} fallback={top.fallback} />
        );
        break;
      case 'papers': screen = <PapersScreen nav={nav} />; break;
      case 'paperMode': screen = <PaperModeScreen nav={nav} />; break;
      case 'revision': screen = <RevisionScreen nav={nav} />; break;
      case 'examPlan': screen = <ExamPlanScreen nav={nav} />; break;
      case 'mock': screen = <MockScreen nav={nav} />; break;
      case 'games': screen = <GamesScreen nav={nav} />; break;
      case 'tutor': screen = <TutorScreen nav={nav} />; break;
      case 'settings': screen = <SettingsScreen nav={nav} />; break;
      case 'search': screen = <SearchScreen nav={nav} />; break;
      case 'library': screen = <LibraryScreen nav={nav} />; break;
      case 'flashcards': screen = <FlashcardsScreen nav={nav} />; break;
      case 'daily': screen = <DailyChallengeScreen nav={nav} />; break;
      case 'progress': screen = <ProgressScreen nav={nav} />; break;
      case 'notes':
        screen = <NotesScreen nav={nav} subject={top.subject} chapter={top.chapter} />;
        break;
      case 'downloads': screen = <DownloadsScreen nav={nav} />; break;
      case 'videos': screen = <VideosScreen nav={nav} />; break;
      case 'live': screen = <LiveScreen nav={nav} />; break;
      case 'liveRoom': screen = <LiveRoomScreen nav={nav} session={top.session} />; break;
      case 'community': screen = <CommunityScreen nav={nav} />; break;
      case 'admin': screen = <AdminScreen nav={nav} />; break;
      case 'notifications': screen = <NotificationsScreen nav={nav} />; break;
      case 'leaderboard': screen = <LeaderboardScreen nav={nav} />; break;
      case 'assignments': screen = <AssignmentsScreen nav={nav} />; break;
      case 'timetable': screen = <TimetableScreen nav={nav} />; break;
      case 'tools': screen = <ToolsScreen nav={nav} />; break;
      case 'planner': screen = <PlannerScreen nav={nav} />; break;
      case 'focus': screen = <FocusScreen nav={nav} />; break;
      case 'formulas': screen = <FormulasScreen nav={nav} />; break;
      case 'dictionary': screen = <DictionaryScreen nav={nav} />; break;
      case 'calculators': screen = <CalculatorsScreen nav={nav} />; break;
      case 'converter': screen = <ConverterScreen nav={nav} />; break;
      case 'periodic': screen = <PeriodicScreen nav={nav} />; break;
      case 'geoQuiz': screen = <GeoQuizScreen nav={nav} />; break;
      case 'typing': screen = <TypingScreen nav={nav} />; break;
      case 'certificates': screen = <CertificatesScreen nav={nav} />; break;
      case 'badges': screen = <BadgesScreen nav={nav} />; break;
      case 'parent': screen = <ParentScreen nav={nav} />; break;
      case 'doubts': screen = <DoubtsScreen nav={nav} />; break;
      case 'polls': screen = <PollsScreen nav={nav} />; break;
      case 'events': screen = <EventsScreen nav={nav} />; break;
      case 'offline': screen = <OfflineScreen nav={nav} />; break;
      case 'accessibility': screen = <AccessibilityScreen nav={nav} />; break;
      case 'help': screen = <HelpScreen nav={nav} />; break;
    }
  } else if (tab === 'home') screen = <HomeScreen nav={nav} />;
  else if (tab === 'learn') screen = <LearnScreen nav={nav} />;
  else if (tab === 'books') screen = <BooksScreen nav={nav} />;
  else if (tab === 'practice') screen = <PracticeScreen nav={nav} />;
  else screen = <MoreScreen nav={nav} />;

  const routeKey = top ? `route-${top.name}-${stack.length}` : `tab-${tab}`;
  const content = (
    <ScreenTransition routeKey={routeKey}>{screen}</ScreenTransition>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <StatusBar style={t.dark ? 'light' : 'dark'} />
      <AmbientBackground />
      {layout.desktop ? (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <Sidebar tab={tab} topName={top?.name} readerKind={top?.name === 'reader' ? top.kind : undefined} go={go} />
          <View style={{ flex: 1 }}>{content}</View>
        </View>
      ) : layout.tablet ? (
        <View style={{ flex: 1 }}>
          <TopBar tab={tab} topName={top?.name} readerKind={top?.name === 'reader' ? top.kind : undefined} go={go} />
          <View style={{ flex: 1 }}>{content}</View>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {content}
          {top?.name !== 'liveRoom' && top?.name !== 'notifications' && (
            <View style={styles.mobileBell}>
              <NotificationBell compact onPress={() => setStack([{ name: 'notifications' }])} />
            </View>
          )}
          <TabBar tab={tab} setTab={(next) => { setStack([]); setTab(next); }} />
        </View>
      )}
    </View>
  );
}

function LoadingScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: '#061214', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <RNText style={{ color: '#E8FFF6', fontSize: 26, fontWeight: '800', textAlign: 'center' }}>The Success Squad</RNText>
      <RNText style={{ color: '#9FC6BB', fontSize: 14, marginTop: 8, textAlign: 'center' }}>Loading… if the server is waking up this can take up to a minute.</RNText>
      <ActivityIndicator color="#2EE6A8" size="large" style={{ marginTop: 20 }} />
    </View>
  );
}
export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Sora_700Bold, Sora_800ExtraBold, Inter_400Regular, Inter_500Medium, Inter_600SemiBold,
  });
  const [fontTimeout, setFontTimeout] = React.useState(false);
  React.useEffect(() => { const id = setTimeout(() => setFontTimeout(true), 3000); return () => clearTimeout(id); }, []);
  if (!fontsLoaded && !fontError && !fontTimeout) return <LoadingScreen />;
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <SiteProvider>
          <Shell />
        </SiteProvider>
      </StoreProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  tabWrap: {
    position: 'absolute', left: 16, right: 16, alignItems: 'center',
  },
  tabBar: { borderRadius: 28, padding: 8, width: '100%', maxWidth: 520 },
  indicator: {
    position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 20, borderWidth: 1,
  },
  tabBtn: {
    flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3, zIndex: 1,
  },
  sidebarWrap: { width: 264, padding: 16, paddingRight: 4 },
  sidebar: { flex: 1, borderRadius: 28, padding: 14 },
  sideItem: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 12, minHeight: 48, borderRadius: 16, borderWidth: 1,
  },
  activeDot: { width: 7, height: 7, borderRadius: 4, marginLeft: 'auto' },
  avatar: {
    width: 38, height: 38, borderRadius: 19,
    alignItems: 'center', justifyContent: 'center',
  },
  profileCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: 18, borderWidth: 1, marginTop: 12,
  },
  topWrap: { paddingHorizontal: 16, paddingTop: 12 },
  topBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    borderRadius: 22, paddingHorizontal: 16, paddingVertical: 8,
  },
  mobileBell: { position: 'absolute', top: 52, right: 16, zIndex: 20 },
  topItem: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    paddingHorizontal: 12, minHeight: 44, borderRadius: 14, borderWidth: 1,
  },
});
