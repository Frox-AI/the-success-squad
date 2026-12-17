import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Platform, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api, setAuthToken, type User } from './api';

// Liquid-glass identity: deep ink-teal ground, mint + coral + ice light
// sources behind frosted panes. No yellow, no purple-blue gradient (Hallmark
// floor + taste-skill: never violet). Every colour is a token here; screens
// never hard-code hex (Hallmark rule 1).
export interface Tokens {
  dark: boolean;
  bg: string; ink: string; muted: string; faint: string;
  glass: string; glassStrong: string; border: string; specular: string;
  mint: string; coral: string; ice: string; onAccent: string;
  danger: string; success: string; chip: string; input: string;
  glowMint: string; glowCoral: string; glowIce: string;
}
const DARK: Tokens = {
  dark: true, bg: '#061214', ink: '#EDF7F3', muted: '#A7C4BC', faint: '#6E8B84',
  glass: 'rgba(196,255,235,0.07)', glassStrong: 'rgba(196,255,235,0.13)',
  border: 'rgba(190,255,232,0.18)', specular: 'rgba(255,255,255,0.55)',
  mint: '#2EE6B0', coral: '#FF7A6B', ice: '#8CD8FF', onAccent: '#04241B',
  danger: '#FF8A7A', success: '#2EE6B0', chip: 'rgba(196,255,235,0.10)',
  input: 'rgba(4,20,22,0.55)',
  glowMint: 'rgba(46,230,176,0.20)', glowCoral: 'rgba(255,122,107,0.16)', glowIce: 'rgba(140,216,255,0.13)',
};
const LIGHT: Tokens = {
  dark: false, bg: '#EAF4F0', ink: '#0A2422', muted: '#3D5C56', faint: '#6E8B84',
  glass: 'rgba(255,255,255,0.55)', glassStrong: 'rgba(255,255,255,0.78)',
  border: 'rgba(10,60,52,0.14)', specular: 'rgba(255,255,255,0.95)',
  mint: '#0B9E74', coral: '#E8543F', ice: '#1B7FB8', onAccent: '#FFFFFF',
  danger: '#C93A2A', success: '#0B9E74', chip: 'rgba(10,60,52,0.07)',
  input: 'rgba(255,255,255,0.75)',
  glowMint: 'rgba(46,230,176,0.35)', glowCoral: 'rgba(255,122,107,0.28)', glowIce: 'rgba(140,216,255,0.35)',
};

export type ThemeMode = 'dark' | 'light' | 'system';
export type MotionMode = 'full' | 'gentle' | 'off';
export interface Settings {
  theme: ThemeMode;
  motion: MotionMode;
  notifyStudy: boolean;
  notifyPapers: boolean;
  notifyGames: boolean;
  leaderboardOptIn: boolean;
  /** accessibility */
  fontScale: number;
  dyslexiaFriendly: boolean;
  highContrast: boolean;
}
export interface Profile { name: string; classLevel: number; goal: string }

interface Store {
  ready: boolean;
  t: Tokens;
  settings: Settings;
  setSettings: (s: Partial<Settings>) => void;
  /** true when springs/stagger must not run (setting off OR system reduced motion) */
  reduceMotion: boolean;
  profile: Profile;
  setProfile: (p: Partial<Profile>) => void;
  user: User | null;
  setSession: (token: string | null, user: User | null) => void;
  setUser: (user: User) => void;
  onboarded: boolean;
  setOnboarded: (v: boolean) => void;
  pinHash: string | null;
  setPinHash: (h: string | null) => void;
  lastSubject: string;
  setLastSubject: (s: string) => void;
}
const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside provider');
  return s;
};
export const useStoreOptional = () => useContext(Ctx);

const KEY = 'success-squad-v1';
interface Persisted {
  settings: Settings; profile: Profile; token: string | null;
  user: User | null; onboarded: boolean; lastSubject: string;
  pinHash: string | null;
}
const DEFAULTS: Persisted = {
  settings: { theme: 'dark', motion: 'full', notifyStudy: true, notifyPapers: true, notifyGames: false, leaderboardOptIn: false, fontScale: 1, dyslexiaFriendly: false, highContrast: false },
  profile: { name: '', classLevel: 10, goal: 'Score high in board exams' },
  token: null, user: null, onboarded: false, lastSubject: 'Mathematics', pinHash: null,
};

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const scheme = useColorScheme();
  const [state, setState] = useState<Persisted>(DEFAULTS);
  const [ready, setReady] = useState(false);
  const [systemReduce, setSystemReduce] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const raw = await Promise.race([AsyncStorage.getItem(KEY), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
        if (raw) {
          const stored = JSON.parse(raw) as Partial<Persisted>;
          const parsed: Persisted = {
            ...DEFAULTS, ...stored,
            settings: { ...DEFAULTS.settings, ...(stored.settings ?? {}) },
            profile: { ...DEFAULTS.profile, ...(stored.profile ?? {}) },
          };
          setState(parsed);
          setAuthToken(parsed.token);
          if (parsed.token) {
            // Session restore BEFORE the auth gate decides: revalidate
            // against the server (same account on web + native), with a
            // timeout so a dead network cannot hang the splash. A 401
            // clears the stale session (-> login gate); a network
            // failure keeps the cached profile for offline use.
            try {
              const { user } = await Promise.race([
                api.me(),
                new Promise<never>((_, reject) =>
                  setTimeout(() => reject(new Error('session restore timed out')), 5000)),
              ]);
              const next = {
                ...parsed, user,
                profile: { name: user.name, classLevel: user.classLevel, goal: user.goal ?? parsed.profile.goal },
              };
              setState(next);
              AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
            } catch (e) {
              if ((e as { status?: number })?.status === 401) {
                setAuthToken(null);
                const next = { ...parsed, token: null, user: null };
                setState(next);
                AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
              }
            }
          }
        }
      } catch { /* first run */ } finally { setReady(true); }
    })();
    AccessibilityInfo.isReduceMotionEnabled().then(setSystemReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduce);
    return () => sub.remove();
  }, []);

  const update = useCallback((patch: Partial<Persisted>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const dark = state.settings.theme === 'system' ? scheme !== 'light' : state.settings.theme === 'dark';
  const baseTokens = dark ? DARK : LIGHT;
  const tokens: Tokens = state.settings.highContrast
    ? {
        ...baseTokens,
        bg: dark ? '#000000' : '#FFFFFF',
        ink: dark ? '#FFFFFF' : '#000000',
        muted: dark ? '#E8FFF6' : '#10201C',
        faint: dark ? '#C9E8DD' : '#2A423C',
        glass: dark ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.95)',
        glassStrong: dark ? 'rgba(255,255,255,0.24)' : '#FFFFFF',
        border: dark ? 'rgba(255,255,255,0.65)' : 'rgba(0,0,0,0.55)',
        chip: dark ? 'rgba(255,255,255,0.20)' : 'rgba(0,0,0,0.10)',
        input: dark ? '#0A1A18' : '#FFFFFF',
      }
    : baseTokens;
  const value = useMemo<Store>(() => ({
    ready,
    t: tokens,
    settings: state.settings,
    setSettings: (s) => update({ settings: { ...state.settings, ...s } }),
    reduceMotion: state.settings.motion === 'off' || systemReduce,
    profile: state.profile,
    setProfile: (p) => update({ profile: { ...state.profile, ...p } }),
    user: state.user,
    setSession: (token, user) => {
      setAuthToken(token);
      update({
        token, user,
        profile: user
          ? { name: user.name, classLevel: user.classLevel, goal: user.goal ?? state.profile.goal }
          : state.profile,
      });
    },
    setUser: (user) => update({ user }),
    onboarded: state.onboarded,
    setOnboarded: (v) => update({ onboarded: v }),
    lastSubject: state.lastSubject,
    setLastSubject: (s) => update({ lastSubject: s }),
    pinHash: state.pinHash,
    setPinHash: (h) => update({ pinHash: h }),
  }), [ready, tokens, state, systemReduce, update]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const isWeb = Platform.OS === 'web';
