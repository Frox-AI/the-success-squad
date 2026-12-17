import { Platform } from 'react-native';

// Web export is served same-origin by the Express server at /app, so relative
// URLs are correct there. Native builds use EXPO_PUBLIC_API_URL when set at
// bundle time, defaulting to the production Render server so a shipped APK
// always talks to the live backend (never a dev machine).
export const API_BASE: string =
  Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_API_URL ?? 'https://the-success-squad.onrender.com');

export type Role = 'student' | 'teacher' | 'admin';
export interface User {
  id: string;
  name: string;
  email: string;
  classLevel: number;
  role?: Role;
  disabled?: boolean;
  xp?: number;
  leaderboardOptIn?: boolean;
  goal?: string;
  preferences?: Record<string, unknown>;
}

/* ---- feature wave types ---- */
export interface PlannerTask { id: string; title: string; subject?: string; dueDate?: string; done?: boolean; priority?: string; createdAt?: string }
export interface Reminder { id: string; title: string; body?: string; at?: string; dueDate?: string; kind?: string }
export interface FocusStats { totalMinutes?: number; sessions?: number; todayMinutes?: number; streak?: number }
export interface Formula { id?: string; title: string; formula: string; subject?: string; classLevel?: number; note?: string; example?: string }
export interface WordInfo { word: string; meaning?: string; definition?: string; partOfSpeech?: string; example?: string; pronunciation?: string }
export interface ElementInfo { atomicNumber: number; symbol: string; name: string; atomicMass?: number|string; category?: string; group?: number; period?: number; electronConfiguration?: string; summary?: string }
export interface GeoQuestion { id: string; question: string; options: string[] }
export interface Certificate { id: string; title: string; name?: string; score?: number|string; code: string; issuedAt?: string; subject?: string }
export interface Badge { id: string; title: string; description?: string; icon?: string; earned?: boolean; earnedAt?: string; xp?: number }
export interface Achievements { xp?: number; level?: number; levelProgress?: number; nextLevelXp?: number; streak?: number; streakFreezes?: number; badges: Badge[] }
export interface ParentSummary { name?: string; classLevel?: number; xp?: number; streak?: number; assignmentsDone?: number; assignmentsTotal?: number; focusMinutes?: number; accuracy?: number; recent?: string[]; [k: string]: unknown }
export interface Doubt { id: string; question: string; subject?: string; classLevel?: number; authorName?: string; answer?: string; answeredBy?: string; status?: string; createdAt?: string }
export interface Poll { id: string; question: string; options: { id?: string; text: string; votes: number }[]; totalVotes?: number; myVote?: number|string|null; createdAt?: string; authorName?: string }
export interface AppEvent { id: string; title: string; description?: string; at?: string; date?: string; location?: string; classLevel?: number }
export interface OfflinePack {
  id: string; title: string; description?: string; sizeMb?: number;
  classLevel?: number; subject?: string; items?: number;
  counts?: { books: number; papers: number; questions: number; notes: number; flashcards: number; formulas: number; total: number };
  manifest?: { bundleUrl?: string; notesUrl?: string; flashcardsUrl?: string; formulasUrl?: string; questionsUrl?: string; papersTruncated?: boolean };
}
export interface HelpItem { id?: string; question: string; answer: string; category?: string }

export const isStaff = (u?: User | null) => u?.role === 'teacher' || u?.role === 'admin';
export const isAdmin = (u?: User | null) => u?.role === 'admin';

export interface Announcement { id: string; title: string; body: string; pinned?: boolean; createdAt?: string }
export interface Assignment {
  id: string; title: string; description?: string; classLevel: number;
  subject?: string; dueDate?: string; myDone?: boolean; createdAt?: string;
}
export interface TimetableEntry { day: string; time: string; subject: string; teacher?: string }
export interface LeaderboardEntry { id?: string; userId?: string; name: string; classLevel?: number; xp: number; rank?: number }
export interface AppNotification {
  id: string; title: string; body?: string; read?: boolean; createdAt?: string; kind?: string;
}
export interface ChannelSettings {
  channelUrl?: string; channelId?: string; channelTitle?: string; youtubeStreamKeySet?: boolean;
}

/* ---- app updates + owner website controls ----
   GET /api/app-version, GET /api/site-config (public reads);
   PUT /api/admin/app-version, PUT /api/admin/site-config (admin,
   partial patches, return the saved object). */
export interface AppVersionInfo {
  /** version the deployed website/server is running (web reload prompt) */
  currentServerVersion: string;
  /** newest APK available for native installs */
  latestApkVersion: string;
  /** direct APK download link; '' when the admin has not set one yet */
  apkUrl: string;
  changelog: string;
  /** true: update prompt cannot be dismissed */
  forceUpdate: boolean;
  /** native installs below this version must update */
  minSupportedVersion: string;
  updatedAt?: string;
}
export type SiteFeatureKey =
  | 'videos' | 'live' | 'community' | 'games' | 'tools' | 'books' | 'papers';
export type SiteFeatures = Record<SiteFeatureKey, boolean>;
export type SiteBannerColour = 'mint' | 'coral' | 'ice' | 'violet' | 'teal';
export interface SiteBanner {
  enabled: boolean; title: string; text: string; link: string;
  colour: SiteBannerColour;
}
export interface SiteCustomSection {
  id: string; title: string; text: string;
  buttonText: string; buttonLink: string;
}
export interface SiteConfig {
  features: SiteFeatures;
  banner: SiteBanner;
  customSections: SiteCustomSection[];
  maintenance: { enabled: boolean; message: string };
  updatedAt?: string;
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  features: {
    videos: true, live: true, community: true, games: true,
    tools: true, books: true, papers: true,
  },
  banner: { enabled: false, title: '', text: '', link: '', colour: 'mint' },
  customSections: [],
  maintenance: { enabled: false, message: '' },
};

const BANNER_COLOURS: SiteBannerColour[] = ['mint', 'coral', 'ice', 'violet', 'teal'];
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Merge a (possibly partial) server payload over the safe defaults so
 *  the UI never crashes on a missing flag and features default ON. */
export function normalizeSiteConfig(raw: unknown): SiteConfig {
  const r = (raw ?? {}) as Partial<SiteConfig>;
  const features = { ...DEFAULT_SITE_CONFIG.features };
  (Object.keys(features) as SiteFeatureKey[]).forEach((k) => {
    if (typeof r.features?.[k] === 'boolean') features[k] = r.features[k];
  });
  const colour = BANNER_COLOURS.includes(r.banner?.colour as SiteBannerColour)
    ? (r.banner?.colour as SiteBannerColour) : 'mint';
  return {
    features,
    banner: {
      enabled: r.banner?.enabled === true,
      title: str(r.banner?.title), text: str(r.banner?.text),
      link: str(r.banner?.link), colour,
    },
    customSections: (Array.isArray(r.customSections) ? r.customSections : [])
      .map((s, i) => ({
        id: str(s?.id) || `section-${i}`,
        title: str(s?.title), text: str(s?.text),
        buttonText: str(s?.buttonText), buttonLink: str(s?.buttonLink),
      })),
    maintenance: {
      enabled: r.maintenance?.enabled === true,
      message: str(r.maintenance?.message),
    },
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
  };
}

export function normalizeAppVersion(raw: unknown): AppVersionInfo {
  const r = (raw ?? {}) as Partial<AppVersionInfo>;
  return {
    currentServerVersion: str(r.currentServerVersion),
    latestApkVersion: str(r.latestApkVersion),
    apkUrl: str(r.apkUrl),
    changelog: str(r.changelog),
    forceUpdate: r.forceUpdate === true,
    minSupportedVersion: str(r.minSupportedVersion),
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : undefined,
  };
}
export interface YtVideo { videoId: string; title: string; published?: string; thumbnail?: string }
export interface LiveSession {
  id: string; title: string; classLevel?: number; subject?: string;
  status: 'live' | 'upcoming' | 'ended' | string; scheduledAt?: string;
  hostName?: string; roomName?: string; jitsiUrl?: string; attendees?: number; attendance?: number; attendeeCount?: number; reactions?: Record<string, number>;
}
export interface LiveChatMessage { id: string; userName: string; text: string; at?: string }
export interface CommunityPost {
  id: string; authorName: string; authorRole?: Role; text: string;
  classLevel?: number; subject?: string; pinned?: boolean;
  likeCount: number; commentCount: number; myLike?: boolean; createdAt?: string;
}
export interface CommunityComment {
  id: string; authorName: string; authorRole?: Role; text: string; createdAt?: string;
}
export interface CommunityReport {
  id: string; postId: string; reason?: string; reporterName?: string;
  postText?: string; authorName?: string; createdAt?: string;
}
export interface AdminStats {
  users?: number; students?: number; teachers?: number; admins?: number;
  posts?: number; assignments?: number; liveSessions?: number; announcements?: number;
  questions?: number; papers?: number; books?: number;
  [k: string]: number | undefined;
}
export interface Book {
  id: string;
  title: string;
  author?: string;
  publisher?: string;
  class: number;
  subject: string;
  source?: string;
  coverUrl?: string;
  readUrl?: string;
  type?: string;
}
export interface Question {
  id: string;
  class: number;
  subject: string;
  chapter: string;
  difficulty: string;
  type: string;
  question_en: string;
  options_en: string[];
  answer_index: number;
  explanation_en?: string;
  source?: string;
}
export interface Paper {
  title: string;
  class: number | string;
  subject: string;
  year: number | string;
  type: string;
  source: string;
  url: string;
}
export interface Chapter {
  band: string; subject: string; title: string; topics: string[];
  class?: number; n?: number | null; bookTitle?: string;
  officialSubject?: string; pdfUrl?: string | null; source?: string; sourceUrl?: string;
}
export interface Health { ok: boolean; questions: number; papers: number; books?: number; users?: number; subjects?: number; subjectSlots?: number; chapters?: number }

/* Chapter revision notes + flashcards for every curriculum chapter
   Classes 1-10 (731 notes), including Art + Physical Education 3-10.
   GET /api/notes?class=&subject=&chapter= / GET /api/flashcards?... */
export interface ChapterFlashcard {
  id: string; class: number; subject: string; book: string;
  chapter: number; chapterTitle: string; front: string; back: string;
}
export interface ChapterNote {
  id: string; class: number; subject: string; book: string;
  chapter: number; title: string; topics: string[];
  summary: string; keyPoints: string[];
  terms: { term: string; meaning: string }[];
  traps: string[]; flashcards: ChapterFlashcard[];
}

// English only: Hindi and Sanskrit never surface in this app, even if an
// upstream index still contains them.
const EXCLUDED = /hindi|sanskrit/i;
const DEVANAGARI = /[\u0900-\u097F]/;
export const isExcluded = (s?: string | null) => !!s && (EXCLUDED.test(s) || DEVANAGARI.test(s));

/**
 * Accurate per-class subjects (mirrors curriculum subjectsByClass, 65
 * slots). This is the instant/offline fallback; api.subjects(cls) is the
 * live source and screens prefer it when it loads. NOT a band union:
 * Classes 1-2 have no EVS/computing, Vocational Education is 6-8 only,
 * Skill Education is Class 9 only, Class 10 has Information Technology.
 */
const CT_AI = 'Computational Thinking and Artificial Intelligence';
export const SUBJECTS_BY_CLASS: Record<number, string[]> = {
  1: ['English', 'Mathematics', 'Art', 'Physical Education'],
  2: ['English', 'Mathematics', 'Art', 'Physical Education'],
  3: ['English', 'Mathematics', 'EVS', CT_AI, 'Art', 'Physical Education'],
  4: ['English', 'Mathematics', 'EVS', CT_AI, 'Art', 'Physical Education'],
  5: ['English', 'Mathematics', 'EVS', CT_AI, 'Art', 'Physical Education'],
  6: ['English', 'Mathematics', 'Science', 'Social Science', CT_AI, 'Vocational Education', 'Art', 'Physical Education'],
  7: ['English', 'Mathematics', 'Science', 'Social Science', CT_AI, 'Vocational Education', 'Art', 'Physical Education'],
  8: ['English', 'Mathematics', 'Science', 'Social Science', CT_AI, 'Vocational Education', 'Art', 'Physical Education'],
  9: ['English', 'Mathematics', 'Science', 'Social Science', 'Information Technology', 'Skill Education', 'Art', 'Physical Education'],
  10: ['English', 'Mathematics', 'Science', 'Social Science', 'Information Technology', 'Art', 'Physical Education'],
};
export const subjectsFor = (cls: number): string[] =>
  SUBJECTS_BY_CLASS[Math.min(10, Math.max(1, Math.round(cls) || 1))] ?? SUBJECTS_BY_CLASS[1];

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

let authToken: string | null = null;
export const setAuthToken = (t: string | null) => { authToken = t; };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('Cannot reach the Success Squad server. Check your connection and try again.', 0);
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error;
    throw new ApiError(
      msg ?? (res.status === 404
        ? 'This part of the server is not available yet. Please try again shortly.'
        : `Server error (${res.status}). Please try again.`),
      res.status,
    );
  }
  return data as T;
}

const qs = (params: Record<string, string | number | undefined>) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  health: () => request<Health>('/api/health'),
  register: (body: { name: string; email: string; password: string; classLevel: number; adminClaimCode?: string }) =>
    request<{ token: string; user: User }>('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: { email: string; password: string }) =>
    request<{ token: string; user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  me: () => request<{ user: User }>('/api/auth/me'),
  updateMe: (body: Partial<{ name: string; classLevel: number; goal: string; leaderboardOptIn: boolean; preferences: Record<string, unknown> }>) =>
    request<{ user: User }>('/api/auth/me', { method: 'PATCH', body: JSON.stringify(body) }),
  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST', body: '{}' }),
  authConfig: () => request<{ otpEnabled: boolean }>('/api/auth/config'),
  otpRequest: (email: string) =>
    request<{ ok: boolean }>('/api/auth/otp/request', { method: 'POST', body: JSON.stringify({ email }) }),
  otpVerify: (email: string, code: string) =>
    request<{ token: string; user: User }>('/api/auth/otp/verify',
      { method: 'POST', body: JSON.stringify({ email, code }) }),
  books: async (cls?: number, subject?: string, per = 24) => {
    // Contract shape is {books:[...]}; the live server currently answers
    // {items:[...]} (same paging shape as papers/questions). Accept both.
    const r = await request<{ books?: Book[]; items?: Book[]; total: number }>(`/api/books${qs({ class: cls, subject, per })}`);
    const books = (r.books ?? r.items ?? []).filter((b) => !isExcluded(b.subject) && !isExcluded(b.title));
    return { books, total: r.total ?? books.length };
  },
  /** Live per-class subjects from /api/subjects?class=N; falls back to
   *  the accurate local table if the server is unreachable. */
  subjects: async (cls: number): Promise<string[]> => {
    try {
      const r = await request<{ subjects?: string[] }>(`/api/subjects${qs({ class: cls })}`);
      const live = (r.subjects ?? []).filter((x) => !isExcluded(x));
      return live.length ? live : subjectsFor(cls);
    } catch { return subjectsFor(cls); }
  },
  chapters: async (cls: number, subject?: string) => {
    const r = await request<Chapter[]>(`/api/chapters${qs({ class: cls, subject })}`);
    return (Array.isArray(r) ? r : []).filter((c) => !isExcluded(c.subject) && !isExcluded(c.title));
  },
  questions: async (params: { class?: number; subject?: string; per?: number; page?: number }) => {
    // Curriculum subject names are sent as-is: the server treats the
    // bank's older labels (Computer Science / Environmental Studies) as
    // aliases of CT & AI / EVS, so both old and new questions surface.
    const r = await request<{ total: number; items: Question[] }>(`/api/questions${qs({ per: 30, ...params })}`);
    return { total: r.total, items: (r.items ?? []).filter((q) => !isExcluded(q.subject) && !isExcluded(q.question_en)) };
  },
  papers: async (params: {
    class?: number; subject?: string; q?: string; per?: number; page?: number;
    type?: string; year?: string;
  }) => {
    const subjectAlias: Record<string, string> = {
      'Computational Thinking and Artificial Intelligence': 'Computer',
      'Vocational Education': 'Vocational', 'Skill Education': 'Skill',
    };
    const subject = params.subject ? (subjectAlias[params.subject] ?? params.subject) : undefined;
    const r = await request<{ total: number; items: Paper[] }>(`/api/papers${qs({ per: 30, ...params, subject })}`);
    return { total: r.total, items: (r.items ?? []).filter((p) => !isExcluded(p.subject) && !isExcluded(p.title)) };
  },
  /** Chapter revision notes for every curriculum chapter Classes 1-10. */
  chapterNotes: async (params: { class?: number; subject?: string; chapter?: string; book?: string }) => {
    const r = await request<{ total: number; totalFlashcards: number; items: ChapterNote[] }>(
      `/api/notes${qs(params)}`);
    return {
      total: r.total ?? 0, totalFlashcards: r.totalFlashcards ?? 0,
      items: (r.items ?? []).filter((n) => !isExcluded(n.subject) && !isExcluded(n.title)),
    };
  },
  flashcards: async (params: { class?: number; subject?: string; chapter?: string; book?: string; limit?: number }) => {
    const r = await request<{ total: number; items: ChapterFlashcard[] }>(
      `/api/flashcards${qs(params)}`);
    return {
      total: r.total ?? 0,
      items: (r.items ?? []).filter((c) => !isExcluded(c.subject) && !isExcluded(c.chapterTitle)),
    };
  },
  words: () => request<{ word: string; meaning: string; options: string[] }[]>('/api/words'),
  tutor: (question: string) =>
    request<{ demo: boolean; found: boolean; title?: string; steps: string[] }>('/api/tutor', {
      method: 'POST', body: JSON.stringify({ question, lang: 'en' }),
    }),
  aiTutor: (question: string, classLevel?: number, subject?: string) =>
    request<{ answer: string; model: string; note: string }>('/api/ai-tutor', { method: 'POST', body: JSON.stringify({ question, classLevel, subject }) }),
  tutorTopics: () => request<{ demo: boolean; note: string; topics: string[] }>('/api/tutor'),

  /* ---- announcements / assignments / timetable / leaderboard / notifications ---- */
  announcements: async (): Promise<Announcement[]> => {
    const r = await request<{ announcements?: Announcement[] } | Announcement[]>('/api/announcements');
    return Array.isArray(r) ? r : (r.announcements ?? []);
  },
  assignments: async (cls?: number): Promise<Assignment[]> => {
    const r = await request<{ assignments?: Assignment[] } | Assignment[]>(`/api/assignments${qs({ class: cls })}`);
    return Array.isArray(r) ? r : (r.assignments ?? []);
  },
  assignmentDone: (id: string, done = true) =>
    request<{ ok: boolean; myDone?: boolean }>(`/api/assignments/${encodeURIComponent(id)}/done`,
      { method: 'POST', body: JSON.stringify({ done }) }),
  timetable: async (cls?: number): Promise<TimetableEntry[]> => {
    const r = await request<{ entries?: TimetableEntry[]; timetable?: TimetableEntry[] } | TimetableEntry[]>(
      `/api/timetable${qs({ class: cls })}`);
    return Array.isArray(r) ? r : (r.entries ?? r.timetable ?? []);
  },
  leaderboard: async (): Promise<LeaderboardEntry[]> => {
    const r = await request<{ leaderboard?: LeaderboardEntry[]; entries?: LeaderboardEntry[] } | LeaderboardEntry[]>(
      '/api/leaderboard');
    return Array.isArray(r) ? r : (r.leaderboard ?? r.entries ?? []);
  },
  notifications: async (): Promise<{ notifications: AppNotification[]; unread: number }> => {
    const r = await request<{ notifications?: AppNotification[]; unread?: number } | AppNotification[]>(
      '/api/notifications');
    const list = Array.isArray(r) ? r : (r.notifications ?? []);
    const unread = Array.isArray(r) ? list.filter((n) => !n.read).length
      : (r.unread ?? list.filter((n) => !n.read).length);
    return { notifications: list, unread };
  },
  notificationsRead: () =>
    request<{ ok: boolean }>('/api/notifications/read', { method: 'POST', body: '{}' }),
  settings: () => request<ChannelSettings>('/api/settings'),

  /* ---- app updates + owner website controls ---- */
  appVersion: async (): Promise<AppVersionInfo> => {
    const r = await request<AppVersionInfo & { appVersion?: AppVersionInfo }>('/api/app-version');
    return normalizeAppVersion(r?.appVersion ?? r);
  },
  siteConfig: async (): Promise<SiteConfig> => {
    const r = await request<SiteConfig & { siteConfig?: SiteConfig; config?: SiteConfig }>(
      '/api/site-config');
    return normalizeSiteConfig(r?.siteConfig ?? r?.config ?? r);
  },
  adminAppVersionSave: async (
    patch: Partial<Omit<AppVersionInfo, 'updatedAt'>>,
  ): Promise<AppVersionInfo> => {
    const r = await request<AppVersionInfo & { appVersion?: AppVersionInfo }>(
      '/api/admin/app-version', { method: 'PUT', body: JSON.stringify(patch) });
    return normalizeAppVersion(r?.appVersion ?? r);
  },
  adminSiteConfigSave: async (
    patch: Partial<Omit<SiteConfig, 'updatedAt'>>,
  ): Promise<SiteConfig> => {
    const r = await request<SiteConfig & { siteConfig?: SiteConfig; config?: SiteConfig }>(
      '/api/admin/site-config', { method: 'PUT', body: JSON.stringify(patch) });
    return normalizeSiteConfig(r?.siteConfig ?? r?.config ?? r);
  },

  /* ---- YouTube ---- */
  youtubeVideos: () => request<{
    configured: boolean;
    channel?: { channelId?: string; title?: string; channelTitle?: string; url?: string } | null;
    videos: YtVideo[];
  }>('/api/youtube/videos'),
  youtubeLive: () => request<{ isLive: boolean; videoId?: string; title?: string }>('/api/youtube/live'),

  /* ---- live classes ---- */
  live: async (): Promise<{ live: LiveSession[]; upcoming: LiveSession[]; past: LiveSession[] }> => {
    const r = await request<{ live?: LiveSession[]; liveNow?: LiveSession[]; upcoming?: LiveSession[]; past?: LiveSession[] }>('/api/live');
    return { live: r.liveNow ?? r.live ?? [], upcoming: r.upcoming ?? [], past: r.past ?? [] };
  },
  liveJoin: (id: string) =>
    request<{ ok: boolean; attendees?: number; attendance?: number; attendeeCount?: number; reactions?: Record<string, number>; session?: LiveSession }>(
      `/api/live/${encodeURIComponent(id)}/join`, { method: 'POST', body: '{}' }),
  liveLeave: (id: string) =>
    request<{ ok: boolean }>(`/api/live/${encodeURIComponent(id)}/leave`, { method: 'POST', body: '{}' }),
  liveChat: async (id: string): Promise<LiveChatMessage[]> => {
    const r = await request<{ messages?: any[] } | any[]>(
      `/api/live/${encodeURIComponent(id)}/chat`);
    const list = Array.isArray(r) ? r : (r.messages ?? []);
    return list.map((m: any) => ({
      id: m.id, text: m.text,
      userName: m.userName || m.name || 'Student',
      at: m.at || m.createdAt,
    }));
  },
  liveChatPost: (id: string, text: string) =>
    request<{ message?: LiveChatMessage; ok?: boolean }>(`/api/live/${encodeURIComponent(id)}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) }),
  liveReact: (id: string, kind: 'heart' | 'like' | 'fire' | 'clap') =>
    request<{ ok: boolean; reactions: Record<string, number> }>(`/api/live/${encodeURIComponent(id)}/react`,
      { method: 'POST', body: JSON.stringify({ kind }) }),

  /* ---- community ---- */
  communityPosts: async (params: { class?: number; subject?: string; q?: string }): Promise<CommunityPost[]> => {
    const r = await request<{ posts?: CommunityPost[] } | CommunityPost[]>(
      `/api/community/posts${qs({ class: params.class, subject: params.subject, q: params.q })}`);
    return Array.isArray(r) ? r : (r.posts ?? []);
  },
  communityCreate: (body: { text: string; classLevel?: number; subject?: string }) =>
    request<{ post: CommunityPost }>('/api/community/posts', { method: 'POST', body: JSON.stringify(body) }),
  communityLike: (id: string) =>
    request<{ ok: boolean; likeCount?: number; myLike?: boolean }>(
      `/api/community/posts/${encodeURIComponent(id)}/like`, { method: 'POST', body: '{}' }),
  communityComments: async (id: string): Promise<CommunityComment[]> => {
    const r = await request<{ comments?: CommunityComment[] } | CommunityComment[]>(
      `/api/community/posts/${encodeURIComponent(id)}/comments`);
    return Array.isArray(r) ? r : (r.comments ?? []);
  },
  communityComment: (id: string, text: string) =>
    request<{ comment: CommunityComment }>(`/api/community/posts/${encodeURIComponent(id)}/comments`,
      { method: 'POST', body: JSON.stringify({ text }) }),
  communityReport: (id: string, reason?: string) =>
    request<{ ok: boolean }>(`/api/community/posts/${encodeURIComponent(id)}/report`,
      { method: 'POST', body: JSON.stringify({ reason: reason ?? '' }) }),

  /* ---- admin / teacher ---- */
  adminStats: () => request<AdminStats>('/api/admin/stats'),
  adminAiSettings: () => request<{ configured: boolean; source: string; maskedKey: string; model: string }>('/api/admin/ai-settings'),
  adminAiSettingsSave: (body: { kiloApiKey?: string; kiloModel?: string }) =>
    request<{ ok: boolean; configured: boolean; source: string; maskedKey: string; model: string }>(
      '/api/admin/ai-settings', { method: 'PUT', body: JSON.stringify(body) }),
  adminAiTest: () =>
    request<{ ok: boolean; configured: boolean; source: string; maskedKey: string; model: string;
      upstreamStatus: number; latencyMs: number | null; answer?: string; error?: string }>(
      '/api/admin/ai-settings/test', { method: 'POST', body: '{}' }),
  adminUsers: async (): Promise<User[]> => {
    const r = await request<{ users?: User[] } | User[]>('/api/admin/users');
    return Array.isArray(r) ? r : (r.users ?? []);
  },
  adminUpdateUser: (id: string, body: Partial<{ role: Role; disabled: boolean }>) =>
    request<{ user: User }>(`/api/admin/users/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(body) }),
  adminAnnouncementCreate: (body: { title: string; body: string; pinned?: boolean }) =>
    request<{ announcement: Announcement }>('/api/admin/announcements',
      { method: 'POST', body: JSON.stringify(body) }),
  adminAnnouncementDelete: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminAssignmentCreate: (body: {
    title: string; description?: string; classLevel: number; subject?: string; dueDate?: string;
  }) => request<{ assignment: Assignment }>('/api/admin/assignments',
    { method: 'POST', body: JSON.stringify(body) }),
  adminTimetableSave: (classLevel: number, entries: TimetableEntry[]) =>
    request<{ ok: boolean }>('/api/admin/timetable',
      { method: 'PUT', body: JSON.stringify({ classLevel, entries }) }),
  adminSettingsSave: (body: { channelUrl?: string; youtubeStreamKey?: string }) =>
    request<ChannelSettings>('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) }),
  adminYoutubeResolve: (channelUrl: string) =>
    request<{
      channelId?: string; channelTitle?: string; title?: string;
      videoCount?: number; videos?: YtVideo[]; configured?: boolean;
    }>('/api/admin/youtube/resolve', { method: 'POST', body: JSON.stringify({ channelUrl }) }),
  adminLiveCreate: (body: {
    title: string; classLevel?: number; subject?: string; scheduledAt?: string;
  }) => request<{ session: LiveSession }>('/api/admin/live', { method: 'POST', body: JSON.stringify(body) }),
  adminLiveStart: (id: string) =>
    request<{ session: LiveSession }>(`/api/admin/live/${encodeURIComponent(id)}/start`,
      { method: 'POST', body: '{}' }),
  adminLiveEnd: (id: string) =>
    request<{ session: LiveSession }>(`/api/admin/live/${encodeURIComponent(id)}/end`,
      { method: 'POST', body: '{}' }),
  adminLiveStreamInfo: () => request<{
    streamUrl?: string; ingestUrl?: string; streamKeySet?: boolean;
    youtubeStreamKeySet?: boolean; instructions?: string;
  }>('/api/admin/live/stream-info'),
  adminCommunityPin: (id: string, pinned: boolean) =>
    request<{ ok: boolean; pinned?: boolean }>(`/api/admin/community/posts/${encodeURIComponent(id)}/pin`,
      { method: 'POST', body: JSON.stringify({ pinned }) }),
  adminCommunityDelete: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/community/posts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminCommunityReports: async (): Promise<CommunityReport[]> => {
    const r = await request<{ reports?: CommunityReport[] } | CommunityReport[]>('/api/admin/community/reports');
    return Array.isArray(r) ? r : (r.reports ?? []);
  },
  /* ---- feature wave ---- */
  plannerTasks: async (): Promise<PlannerTask[]> => {
    const r = await request<{ tasks?: PlannerTask[] } | PlannerTask[]>('/api/planner/tasks');
    return Array.isArray(r) ? r : (r.tasks ?? []);
  },
  plannerCreate: (body: { title: string; subject?: string; dueDate?: string; priority?: string }) =>
    request<{ task: PlannerTask }>('/api/planner/tasks', { method: 'POST', body: JSON.stringify(body) }),
  plannerDelete: (id: string) =>
    request<{ ok: boolean }>(`/api/planner/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  plannerDone: (id: string, done = true) =>
    request<{ ok: boolean; task?: PlannerTask }>(`/api/planner/tasks/${encodeURIComponent(id)}/done`,
      { method: 'POST', body: JSON.stringify({ done }) }),
  reminders: async (): Promise<Reminder[]> => {
    const r = await request<{ reminders?: Reminder[] } | Reminder[]>('/api/reminders');
    return Array.isArray(r) ? r : (r.reminders ?? []);
  },
  focusSession: (body: { minutes: number; mode?: string }) =>
    request<{ ok: boolean; stats?: FocusStats }>('/api/focus/sessions',
      { method: 'POST', body: JSON.stringify(body) }),
  focusStats: () => request<FocusStats>('/api/focus/stats'),
  formulas: async (cls?: number, subject?: string): Promise<Formula[]> => {
    // Server content uses name/expression/notes/class; the UI uses
    // title/formula/note/classLevel. Normalise both shapes here so the
    // Formula bank never renders blank cards (Wave 9 bug fix).
    type RawFormula = Partial<Formula> & {
      name?: string; expression?: string; notes?: string; class?: number;
    };
    const r = await request<{ formulas?: RawFormula[] } | RawFormula[]>(
      `/api/formulas${qs({ class: cls, subject })}`);
    const raw = Array.isArray(r) ? r : (r.formulas ?? []);
    return raw.map((f, i) => ({
      id: f.id ?? `formula-${f.class ?? f.classLevel ?? 'all'}-${i}`,
      title: f.title ?? f.name ?? 'Formula',
      formula: f.formula ?? f.expression ?? '',
      subject: f.subject,
      classLevel: f.classLevel ?? f.class,
      note: f.note ?? f.notes,
      example: f.example,
    })).filter((f) => f.formula.length > 0);
  },
  wordOfDay: () => request<WordInfo & { date?: string }>('/api/word-of-day'),
  dictionary: async (q: string): Promise<WordInfo[]> => {
    const r = await request<{ results?: WordInfo[]; entries?: WordInfo[] } | WordInfo[]>(
      `/api/dictionary${qs({ q })}`);
    return Array.isArray(r) ? r : (r.results ?? r.entries ?? []);
  },
  elements: async (): Promise<ElementInfo[]> => {
    const r = await request<{ elements?: ElementInfo[] } | ElementInfo[]>('/api/elements');
    return Array.isArray(r) ? r : (r.elements ?? []);
  },
  geoQuiz: async (): Promise<GeoQuestion[]> => {
    const r = await request<{ questions?: GeoQuestion[] } | GeoQuestion[]>('/api/geo-quiz');
    return Array.isArray(r) ? r : (r.questions ?? []);
  },
  geoCheck: (id: string, answer: string) =>
    request<{ correct: boolean; correctAnswer?: string; explanation?: string }>('/api/geo-quiz/check',
      { method: 'POST', body: JSON.stringify({ id, answer }) }),
  certificates: async (): Promise<Certificate[]> => {
    const r = await request<{ certificates?: Certificate[] } | Certificate[]>('/api/certificates');
    return Array.isArray(r) ? r : (r.certificates ?? []);
  },
  certificateCreate: (body: { title: string; score?: number; subject?: string }) =>
    request<{ certificate: Certificate }>('/api/certificates', { method: 'POST', body: JSON.stringify(body) }),
  achievements: async (): Promise<Achievements> => {
    const r = await request<Achievements & { badges?: Badge[] }>('/api/achievements');
    return { ...r, badges: r.badges ?? [] };
  },
  streakFreezeUse: () =>
    request<{ ok: boolean; streakFreezes?: number }>('/api/achievements/streak-freeze/use',
      { method: 'POST', body: '{}' }),
  parentSummary: () => request<ParentSummary>('/api/parent/summary'),
  parentShareLink: () =>
    request<{ url?: string; link?: string; code?: string }>('/api/parent/share-link',
      { method: 'POST', body: '{}' }),
  doubtsMine: async (): Promise<Doubt[]> => {
    const r = await request<{ doubts?: Doubt[] } | Doubt[]>('/api/doubts');
    return Array.isArray(r) ? r : (r.doubts ?? []);
  },
  doubtCreate: (body: { question: string; subject?: string; classLevel?: number }) =>
    request<{ doubt: Doubt }>('/api/doubts', { method: 'POST', body: JSON.stringify(body) }),
  adminDoubts: async (): Promise<Doubt[]> => {
    const r = await request<{ doubts?: Doubt[] } | Doubt[]>('/api/admin/doubts');
    return Array.isArray(r) ? r : (r.doubts ?? []);
  },
  adminDoubtAnswer: (id: string, answer: string) =>
    request<{ doubt: Doubt }>(`/api/admin/doubts/${encodeURIComponent(id)}/answer`,
      { method: 'POST', body: JSON.stringify({ answer }) }),
  polls: async (): Promise<Poll[]> => {
    const r = await request<{ polls?: Poll[] } | Poll[]>('/api/community/polls');
    return Array.isArray(r) ? r : (r.polls ?? []);
  },
  pollCreate: (body: { question: string; options: string[] }) =>
    request<{ poll: Poll }>('/api/community/polls', { method: 'POST', body: JSON.stringify(body) }),
  pollVote: (id: string, optionIndex: number) =>
    request<{ poll?: Poll; ok?: boolean }>(`/api/community/polls/${encodeURIComponent(id)}/vote`,
      { method: 'POST', body: JSON.stringify({ optionIndex, option: optionIndex }) }),
  events: async (): Promise<AppEvent[]> => {
    const r = await request<{ events?: AppEvent[] } | AppEvent[]>('/api/events');
    return Array.isArray(r) ? r : (r.events ?? []);
  },
  adminEventCreate: (body: { title: string; description?: string; at?: string; location?: string; classLevel?: number }) =>
    request<{ event: AppEvent }>('/api/admin/events', { method: 'POST', body: JSON.stringify(body) }),
  offlinePacks: async (cls?: number): Promise<OfflinePack[]> => {
    const r = await request<{ packs?: OfflinePack[] } | OfflinePack[]>(
      `/api/offline-packs${qs({ class: cls })}`);
    const packs = Array.isArray(r) ? r : (r.packs ?? []);
    // Never render a blank pack card if an older server omits the title.
    return packs.map((pack) => ({
      ...pack,
      title: pack.title || `Class ${pack.classLevel ?? ''} ${pack.subject ?? 'Study'} pack`.trim(),
      items: pack.items ?? pack.counts?.total,
    })).filter((pack) => !isExcluded(pack.subject));
  },
  /** Full downloadable bundle for one class+subject (Wave 10). */
  offlinePackBundle: (classLevel: number, subject: string) =>
    request<Record<string, unknown>>(
      `/api/offline-pack${qs({ class: classLevel, subject })}`),
  exportData: () => request<Record<string, unknown>>('/api/me/export'),
  help: async (): Promise<HelpItem[]> => {
    const r = await request<{ items?: HelpItem[]; faqs?: HelpItem[] } | HelpItem[]>('/api/help');
    return Array.isArray(r) ? r : (r.items ?? r.faqs ?? []);
  },
};

/** In-app viewer URLs (proxied by the server, never a redirect out). */
export const paperViewUrl = (url: string) => `${API_BASE}/api/papers/view?url=${encodeURIComponent(url)}`;
export const bookViewUrl = (book: Book) =>
  book.readUrl ? `${API_BASE}/api/books/view?url=${encodeURIComponent(book.readUrl)}` : '';
