import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image, Linking, Platform, ScrollView, StyleSheet, TextInput, View,
  type NativeScrollEvent, type NativeSyntheticEvent,
} from 'react-native';
import { Text } from './text';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Bookmark, BookmarkCheck, BookOpen, CalendarDays, Check, ChevronLeft, ChevronRight,
  Clock3, Download, FileText, Flame, Layers, Library, Minus, NotebookPen, Plus,
  Search, Sparkles, Trash2, Type, X, type LucideIcon,
} from 'lucide-react-native';
import {
  API_BASE, api, isExcluded, subjectsFor, type Book, type Paper, type Question,
} from './api';
import { useStore } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI,
  Glass, Press, PrimaryButton, QuestionCard, Rise, Screen, SectionTitle, Skeleton,
  subjectIcon, useFetch, useLayout,
} from './components';
import {
  AnimatedBar, AnimatedCounter, FlipCard, ProgressRing, colWidth,
} from './motion';
import type { Nav } from './nav';
import { computeInsights } from './analytics';
import { buildProgressReport, formatProgressReport } from './report';
import { copyOrShare } from './toolkit';

/* =====================================================================
   Features + native reader.

   Backend contract coded against (reader agent is building it):
     GET  /api/reader/info?url=  -> {kind:'pdf'|'article'|'metadata',
            pageCount?, title?, source?, attribution?, downloadUrl?,
            blocks? (article), metadata?}
     GET  /api/reader/page?url=&n=&w=   -> page image (n is 1-based
            unless info.pageBase === 0)
     GET  /api/reader/text?url=&n=      -> {text} | plain text
     GET  /api/search?q=                -> grouped results
     GET/POST/DELETE /api/bookmarks     (auth)
     GET/POST/DELETE /api/notes         (auth)
     GET/POST        /api/progress      (auth)
   Every call degrades honestly: a 404 shows a real "not available yet"
   state (reader/search) or falls back to the on-device store
   (bookmarks/notes/progress are local-first, sync is best-effort).
   Nothing here invents content.
   ===================================================================== */

/* ---------------- local stores (account-first) ---------------- */
export interface BookmarkItem {
  id: string; kind: 'book' | 'paper' | 'page';
  title: string; url?: string; page?: number;
  subject?: string; classLevel?: number; book?: Book; at: number;
}
export interface NoteItem {
  id: string; subject: string; chapter: string; classLevel: number;
  text: string; at: number;
}
export interface Attempt {
  id: string; at: number; subject: string; chapter: string;
  correct: boolean;
  source: 'practice' | 'mock' | 'flashcard' | 'daily' | 'revision' | 'paper';
}
export interface RecentItem {
  id: string; title: string; url: string; kind: 'paper' | 'book';
  source?: string; at: number;
}
export interface DownloadItem { id: string; title: string; url: string; at: number }

const KEYS = {
  bookmarks: 'ss-bookmarks-v1', notes: 'ss-notes-v1', attempts: 'ss-attempts-v1',
  recent: 'ss-recent-v1', downloads: 'ss-downloads-v1', daily: 'ss-daily-v1',
} as const;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

async function loadList<T>(key: string): Promise<T[]> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
async function saveList<T>(key: string, list: T[]): Promise<void> {
  try { await AsyncStorage.setItem(key, JSON.stringify(list)); } catch { /* device full/blocked */ }
  emit();
}

/** Load a local list and re-load whenever any store changes. */
export function useLocalList<T>(key: string): { items: T[]; ready: boolean; reload: () => void } {
  const [items, setItems] = useState<T[]>([]);
  const [ready, setReady] = useState(false);
  const reload = useCallback(() => {
    loadList<T>(key).then((l) => { setItems(l); setReady(true); });
  }, [key]);
  useEffect(() => {
    reload();
    listeners.add(reload);
    return () => { listeners.delete(reload); };
  }, [reload]);
  return { items, ready, reload };
}
export const useBookmarks = () => useLocalList<BookmarkItem>(KEYS.bookmarks);
export const useAttempts = () => useLocalList<Attempt>(KEYS.attempts);
export const useRecent = () => useLocalList<RecentItem>(KEYS.recent);

/* ---------------- new-endpoint API client ----------------
   api.ts is shared/frozen for this workstream, so the reader/search/
   sync calls live here. The auth token is read from the same persisted
   store theme.tsx writes ('success-squad-v1'). */
export class FeatureApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}
async function authToken(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem('success-squad-v1');
    return raw ? (JSON.parse(raw).token ?? null) : null;
  } catch { return null; }
}
async function fapi<T>(
  path: string, init?: RequestInit & { timeoutMs?: number },
): Promise<T> {
  const token = await authToken();
  const { timeoutMs = 35_000, ...rest } = init ?? {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(rest.headers ?? {}),
      },
    });
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    throw new FeatureApiError(
      aborted
        ? `That took longer than ${Math.round(timeoutMs / 1000)} seconds, so it was stopped. Tap Retry — chapters already prepared open instantly.`
        : 'Cannot reach the Success Squad server. Check your connection and try again.',
      0,
    );
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* plain text */ }
  if (!res.ok) {
    const msg = (data as { error?: string } | null)?.error;
    throw new FeatureApiError(
      msg ?? (res.status === 404
        ? 'This part of the server is not available yet. Please try again shortly.'
        : `Server error (${res.status}). Please try again.`),
      res.status,
    );
  }
  return (data ?? text) as T;
}
const enc = encodeURIComponent;

/* ---------------- store actions (+ best-effort sync) ---------------- */
export async function toggleBookmark(item: Omit<BookmarkItem, 'id' | 'at'>): Promise<boolean> {
  const list = await loadList<BookmarkItem>(KEYS.bookmarks);
  const match = (b: BookmarkItem) =>
    b.kind === item.kind && b.url === item.url && b.page === item.page;
  const existing = list.find(match);
  if (existing) {
    await saveList(KEYS.bookmarks, list.filter((b) => b.id !== existing.id));
    fapi(`/api/bookmarks/${enc(existing.id)}`, { method: 'DELETE' }).catch(() => {});
    return false;
  }
  const created: BookmarkItem = { ...item, id: uid(), at: Date.now() };
  await saveList(KEYS.bookmarks, [created, ...list]);
  fapi('/api/bookmarks', { method: 'POST', body: JSON.stringify(created) }).catch(() => {});
  return true;
}
export async function removeBookmark(id: string): Promise<void> {
  const list = await loadList<BookmarkItem>(KEYS.bookmarks);
  await saveList(KEYS.bookmarks, list.filter((b) => b.id !== id));
  fapi(`/api/bookmarks/${enc(id)}`, { method: 'DELETE' }).catch(() => {});
}
export const bookmarkKey = (kind: string, url?: string, page?: number) =>
  `${kind}|${url ?? ''}|${page ?? ''}`;

export async function recordAttempt(a: Omit<Attempt, 'id' | 'at'>): Promise<void> {
  const list = await loadList<Attempt>(KEYS.attempts);
  const created: Attempt = { ...a, id: uid(), at: Date.now() };
  await saveList(KEYS.attempts, [created, ...list].slice(0, 1500));
  if (await authToken()) {
    fapi('/api/progress', { method: 'POST', body: JSON.stringify(created) }).catch(() => {});
  }
}
export async function addRecent(item: Omit<RecentItem, 'id' | 'at'>): Promise<void> {
  const list = await loadList<RecentItem>(KEYS.recent);
  const next = [
    { ...item, id: uid(), at: Date.now() },
    ...list.filter((r) => r.url !== item.url),
  ].slice(0, 24);
  await saveList(KEYS.recent, next);
}
export async function addDownload(item: Omit<DownloadItem, 'id' | 'at'>): Promise<void> {
  const list = await loadList<DownloadItem>(KEYS.downloads);
  await saveList(KEYS.downloads, [
    { ...item, id: uid(), at: Date.now() },
    ...list.filter((d) => d.url !== item.url),
  ].slice(0, 60));
}
export async function saveNote(note: Omit<NoteItem, 'id' | 'at'>): Promise<NoteItem> {
  const list = await loadList<NoteItem>(KEYS.notes);
  const created: NoteItem = { ...note, id: uid(), at: Date.now() };
  await saveList(KEYS.notes, [created, ...list]);
  if (await authToken()) {
    fapi('/api/notes', { method: 'POST', body: JSON.stringify(created) }).catch(() => {});
  }
  return created;
}
export async function removeNote(id: string): Promise<void> {
  const list = await loadList<NoteItem>(KEYS.notes);
  await saveList(KEYS.notes, list.filter((n) => n.id !== id));
  fapi(`/api/notes/${enc(id)}`, { method: 'DELETE' }).catch(() => {});
}

/** Merge server copies into the local store when signed in. Returns a
 *  human note for the UI; never throws, never blocks local use. */
async function syncList<T extends { id: string }>(
  key: string, path: string, pick: (data: unknown) => T[],
): Promise<string> {
  if (!(await authToken())) return 'Saved on this device. Sign in to sync across devices.';
  try {
    const data = await fapi<unknown>(path);
    const remote = pick(data);
    if (remote.length) {
      const local = await loadList<T>(key);
      const ids = new Set(local.map((x) => x.id));
      const merged = [...remote.filter((x) => x.id && !ids.has(x.id)), ...local];
      await saveList(key, merged);
    }
    return 'Synced with your account.';
  } catch (e) {
    return e instanceof FeatureApiError && e.status === 404
      ? 'Saved on this device. Account sync for this is not switched on yet.'
      : 'Saved on this device. Sync could not reach the server just now.';
  }
}
const asArray = <T,>(data: unknown, field: string): T[] => {
  if (Array.isArray(data)) return data as T[];
  const v = (data as Record<string, unknown> | null)?.[field];
  return Array.isArray(v) ? (v as T[]) : [];
};

/* =====================================================================
   NATIVE READER — papers and books, rendered page by page inside the
   app. No iframe, no WebView, no redirect out.
   ===================================================================== */
interface ArticleBlock {
  type: 'heading' | 'paragraph' | 'image' | 'list' | 'quote';
  text?: string; src?: string; items?: string[];
}
interface ReaderSection { id: string; title: string; pageCount: number | null }
interface ReaderInfo {
  kind: 'pdf' | 'article' | 'metadata';
  pageCount: number;
  /** NCERT books: chapters fetched lazily; pageCount is null until a
   *  section is opened (info?section=NN), and page n is within-section. */
  sections: ReaderSection[];
  pageBase: 0 | 1;
  title?: string; source?: string; attribution?: string;
  downloadUrl?: string;
  blocks: ArticleBlock[];
  metadata: [string, string][];
}
function normalizeInfo(raw: unknown, fallbackTitle: string): ReaderInfo {
  const r = (raw ?? {}) as Record<string, unknown>;
  const kindRaw = String(r.kind ?? r.type ?? 'metadata').toLowerCase();
  const kind = kindRaw === 'pdf' ? 'pdf' : kindRaw === 'article' ? 'article' : 'metadata';
  const rawBlocks = (r.blocks ?? r.article ?? r.content ?? []) as unknown[];
  const blocks: ArticleBlock[] = (Array.isArray(rawBlocks) ? rawBlocks : []).map((b) => {
    if (typeof b === 'string') return { type: 'paragraph' as const, text: b };
    const o = b as Record<string, unknown>;
    const bt = String(o.type ?? 'paragraph').toLowerCase();
    return {
      type: (['heading', 'image', 'list', 'quote'].includes(bt) ? bt : 'paragraph') as ArticleBlock['type'],
      text: typeof o.text === 'string' ? o.text : undefined,
      src: typeof (o.src ?? o.url ?? o.image) === 'string'
        ? String(o.src ?? o.url ?? o.image) : undefined,
      items: Array.isArray(o.items) ? o.items.map(String) : undefined,
    };
  }).filter((b) => !isExcluded(b.text));
  const metaRaw = (r.metadata ?? {}) as Record<string, unknown>;
  const metadata: [string, string][] = Object.entries(metaRaw)
    .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
    .map(([k, v]) => [k, String(v)]);
  const sections: ReaderSection[] = (Array.isArray(r.sections) ? r.sections : [])
    .map((sec) => {
      const o = (sec ?? {}) as Record<string, unknown>;
      return {
        id: String(o.id ?? ''),
        title: typeof o.title === 'string' ? o.title : `Section ${o.id ?? ''}`,
        pageCount: o.pageCount == null ? null : Math.max(0, Number(o.pageCount) || 0),
      };
    })
    .filter((sec) => sec.id !== '');
  return {
    kind,
    sections,
    pageCount: Math.max(0, Number(r.pageCount ?? r.pages ?? r.totalPages ?? 0) || 0),
    pageBase: r.pageBase === 0 ? 0 : 1,
    title: typeof r.title === 'string' ? r.title : fallbackTitle,
    source: typeof r.source === 'string' ? r.source : undefined,
    attribution: typeof r.attribution === 'string' ? r.attribution : undefined,
    downloadUrl: typeof (r.downloadUrl ?? r.download) === 'string'
      ? String(r.downloadUrl ?? r.download) : undefined,
    blocks, metadata,
  };
}
const pageImageUrl = (url: string, n: number, w: number, section?: string | null) =>
  `${API_BASE}/api/reader/page?url=${enc(url)}&n=${n}&w=${Math.round(w)}${section ? `&section=${enc(section)}` : ''}`;
const hostOf = (url: string) => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
};

export function ReaderScreen({ nav, title, url, kind = 'paper', source, fallback }: {
  nav: Nav; title: string; url: string;
  kind?: 'paper' | 'book'; source?: string; fallback?: string;
}) {
  const { t } = useStore();
  const layout = useLayout();
  const info = useFetch(
    () => fapi<unknown>(`/api/reader/info?url=${enc(url)}`, { timeoutMs: 115_000 }).then((r) => normalizeInfo(r, title)),
    [url]);
  const [page, setPage] = useState(1); // 1-based for display, always
  const [sectionId, setSectionId] = useState<string | null>(null);
  const [sectionCounts, setSectionCounts] = useState<Record<string, number>>({});
  const [sectionLoading, setSectionLoading] = useState(false);
  const [sectionElapsed, setSectionElapsed] = useState(0);
  useEffect(() => {
    if (!sectionLoading) { setSectionElapsed(0); return; }
    const started = Date.now();
    const id = setInterval(
      () => setSectionElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(id);
  }, [sectionLoading]);
  const [sectionError, setSectionError] = useState('');
  const [sectionNonce, setSectionNonce] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [textMode, setTextMode] = useState(false);
  const [jump, setJump] = useState('');
  const bookmarks = useBookmarks();
  const scrollRef = useRef<ScrollView>(null);
  const offsets = useRef<number[]>([]);
  const ratios = useRef<Record<number, number>>({});
  const bodyY = useRef(0);
  const [, force] = useState(0);
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);

  useEffect(() => {
    if (url) void addRecent({ title, url, kind, source });
  }, [url, title, kind, source]);

  const data = info.data;
  const sections = data?.sections ?? [];
  const activeSection = sections.find((sec) => sec.id === sectionId) ?? null;
  // With sections, pages are addressed within the open chapter; its
  // pageCount arrives only after info?section=NN prepares it.
  const pageCount = sections.length
    ? (sectionId ? (sectionCounts[sectionId] ?? activeSection?.pageCount ?? 0) : 0)
    : (data?.pageCount ?? 0);

  // Default to the first real chapter (skip prelims "00" when present).
  useEffect(() => {
    if (sections.length && !sectionId) {
      setSectionId((sections.find((sec) => sec.id !== '00') ?? sections[0]).id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Opening a chapter: ask the backend to prepare it (first open can
  // take a while for NCERT) and learn its page count.
  useEffect(() => {
    if (!sectionId || !sections.length) return;
    const known = sectionCounts[sectionId] ?? sections.find((sec) => sec.id === sectionId)?.pageCount;
    setPage(1); offsets.current = []; ratios.current = {};
    if (known) return;
    let live = true;
    setSectionLoading(true); setSectionError('');
    fapi<unknown>(`/api/reader/info?url=${enc(url)}&section=${enc(sectionId)}`, { timeoutMs: 115_000 })
      .then((r) => normalizeInfo(r, title))
      .then((fresh) => {
        if (!live) return;
        const counts: Record<string, number> = {};
        fresh.sections.forEach((sec) => { if (sec.pageCount) counts[sec.id] = sec.pageCount; });
        setSectionCounts((prev) => ({ ...prev, ...counts }));
        if (!counts[sectionId]) setSectionError('This chapter reported no pages. Try another chapter.');
      })
      .catch((e) => { if (live) setSectionError(e instanceof Error ? e.message : 'This chapter could not be opened.'); })
      .finally(() => { if (live) setSectionLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionId, url, sectionNonce]);
  const serverPage = useCallback(
    (display: number) => (data?.pageBase === 0 ? display - 1 : display),
    [data?.pageBase]);
  const pageBookmarked = bookmarks.items.some(
    (b) => b.kind === 'page' && b.url === url && b.page === page);
  const attribution = data?.attribution
    ?? (data?.source || source
      ? `Source: ${data?.source || source}${hostOf(url) ? ` · ${hostOf(url)}` : ''}`
      : hostOf(url) ? `Source: ${hostOf(url)}` : '');

  const jumpTo = (target: number) => {
    const clamped = Math.max(1, Math.min(pageCount || 1, target));
    setPage(clamped);
    const y = offsets.current[clamped - 1];
    if (y !== undefined) {
      scrollRef.current?.scrollTo({ y: Math.max(0, bodyY.current + y - 8), animated: true });
    }
  };
  const onPagesScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y + 120 - bodyY.current;
    let current = 1;
    offsets.current.forEach((off, i) => { if (off !== undefined && off <= y) current = i + 1; });
    if (current !== page) setPage(current);
  };
  const download = async () => {
    // Sectioned (NCERT) books download the open chapter; everything
    // else downloads the whole document through our server.
    const sectionQs = sectionId && sections.length ? `&section=${enc(sectionId)}` : '';
    const href = data?.downloadUrl && !sectionQs
      ? (data.downloadUrl.startsWith('http') ? data.downloadUrl : `${API_BASE}${data.downloadUrl}`)
      : `${API_BASE}/api/reader/download?url=${enc(url)}${sectionQs}`;
    await addDownload({ title, url: href });
    Linking.openURL(href).catch(() => {});
  };

  /* ---- toolbar ---- */
  const toolBtn = (label: string, Icon: LucideIcon, onPress: () => void, active = false) => (
    <Press key={label} onPress={onPress} label={label}>
      <View style={[styles.toolBtn, {
        backgroundColor: active ? t.mint : t.chip, borderColor: t.border,
      }]}>
        <Icon size={19} color={active ? t.onAccent : t.ink} />
      </View>
    </Press>
  );
  const toolbar = data && (
    <Glass strong style={styles.toolbar}>
      <View style={{ flex: 1, minWidth: 140 }}>
        <Text numberOfLines={2} style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink, lineHeight: 20 }}>
          {data.title ?? title}
        </Text>
        {attribution ? (
          <Text numberOfLines={1} style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted, marginTop: 2 }}>
            {attribution}
          </Text>
        ) : null}
      </View>
      {data.kind === 'pdf' && pageCount > 0 && (
        <>
          {toolBtn('Zoom out', Minus, () => setZoom((z) => Math.max(0.6, +(z - 0.2).toFixed(2))))}
          <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, minWidth: 44, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </Text>
          {toolBtn('Zoom in', Plus, () => setZoom((z) => Math.min(2.6, +(z + 0.2).toFixed(2))))}
          {toolBtn(textMode ? 'Page images' : 'Text mode', Type, () => setTextMode((v) => !v), textMode)}
        </>
      )}
      {toolBtn(pageBookmarked ? 'Remove page bookmark' : 'Bookmark this page',
        pageBookmarked ? BookmarkCheck : Bookmark,
        () => { void toggleBookmark({ kind: 'page', title, url, page, subject: source }); },
        pageBookmarked)}
      {toolBtn('Download', Download, () => { void download(); })}
    </Glass>
  );

  /* ---- page jump + indicator ---- */
  const pager = data?.kind === 'pdf' && pageCount > 0 && (
    <Glass strong style={styles.pager}>
      {toolBtn('Previous page', ChevronLeft, () => jumpTo(page - 1))}
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>
        Page {page} of {pageCount}
      </Text>
      <TextInput
        value={jump} onChangeText={setJump} keyboardType="number-pad"
        placeholder="Go to…" placeholderTextColor={t.faint}
        accessibilityLabel="Jump to page"
        returnKeyType="go"
        onSubmitEditing={() => { const n = parseInt(jump, 10); if (!Number.isNaN(n)) jumpTo(n); setJump(''); }}
        style={[styles.jumpInput, { backgroundColor: t.input, borderColor: t.border, color: t.ink }]}
      />
      {toolBtn('Next page', ChevronRight, () => jumpTo(page + 1))}
    </Glass>
  );

  /* ---- body states ---- */
  let body: React.ReactNode;
  if (info.loading) {
    body = (
      <>
        <Glass style={{ padding: 18, marginBottom: 14 }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
            Opening {kind === 'book' ? 'your book' : 'this paper'}…
          </Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 20, marginTop: 4 }}>
            {hostOf(url).includes('ncert')
              ? 'NCERT chapters are prepared on first open and can take up to a minute. After that, this book opens instantly.'
              : 'The pages are being prepared inside the app. First opens can take a little while; later opens are instant.'}
          </Text>
        </Glass>
        <Skeleton height={520} /><Skeleton height={520} />
      </>
    );
  } else if (info.error || !data) {
    body = (
      <ErrorState
        message={`${info.error ?? 'The reader could not open this.'} ${fallback ?? 'Nothing has been substituted — try again, or pick another copy from the list.'}`}
        onRetry={info.retry}
      />
    );
  } else if (data.kind === 'metadata') {
    body = (
      <Glass style={{ padding: 24, gap: 12 }}>
        <BookOpen size={32} color={t.ice} />
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>
          Only catalogue details are available
        </Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
          The source has not provided a readable copy of this {kind} yet, so there are no
          pages to show. Here is everything the catalogue knows:
        </Text>
        {data.metadata.map(([k, v]) => (
          <View key={k} style={styles.metaRow}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, textTransform: 'capitalize' }}>{k}</Text>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, flex: 1, textAlign: 'right' }}>{v}</Text>
          </View>
        ))}
        <PrimaryButton label="Download from source" onPress={() => { void download(); }} />
      </Glass>
    );
  } else if (data.kind === 'article') {
    body = data.blocks.length === 0 ? (
      <EmptyState title="No readable text came back"
        body="The source returned an article with no content blocks. Try again shortly, or download the original." />
    ) : (
      <Glass style={{ padding: layout.desktop ? 36 : 22, gap: 14 }}>
        {data.blocks.map((b, i) => {
          if (b.type === 'heading') {
            return <Text key={i} style={{ fontFamily: FONT_DISPLAY, fontSize: 21, color: t.ink, lineHeight: 28, marginTop: 8 }}>{b.text}</Text>;
          }
          if (b.type === 'image' && b.src) {
            return (
              <Image key={i} source={{ uri: b.src.startsWith('http') ? b.src : `${API_BASE}${b.src}` }}
                style={{ width: '100%', height: 280, borderRadius: 16 }} resizeMode="contain"
                accessibilityLabel="Article image" />
            );
          }
          if (b.type === 'list') {
            return (
              <View key={i} style={{ gap: 6 }}>
                {(b.items ?? []).map((item, j) => (
                  <Text key={j} style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.ink, lineHeight: 23 }}>
                    ·  {item}
                  </Text>
                ))}
              </View>
            );
          }
          if (b.type === 'quote') {
            return (
              <View key={i} style={{ borderLeftWidth: 3, borderLeftColor: t.mint, paddingLeft: 14 }}>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.muted, lineHeight: 23, fontStyle: 'italic' }}>{b.text}</Text>
              </View>
            );
          }
          return <Text key={i} style={{ fontFamily: FONT_BODY, fontSize: 16, color: t.ink, lineHeight: 26 }}>{b.text}</Text>;
        })}
      </Glass>
    );
  } else if (sections.length && sectionLoading) {
    body = (
      <>
        <Glass style={{ padding: 18, marginBottom: 14 }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
            Preparing {activeSection?.title ?? 'this chapter'}…
          </Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 20, marginTop: 4 }}>
            NCERT chapter files are fetched and rendered on first open — the NCERT
            source is slow, so this can take up to about 100 seconds
            {sectionElapsed > 0 ? ` (${sectionElapsed}s so far)` : ''}. It stops with
            an honest error after that, never hangs forever. This chapter will
            open instantly next time.
          </Text>
          {sectionElapsed >= 30 && (
            <View style={{ marginTop: 12 }}>
              <PrimaryButton label="Retry now" onPress={() => setSectionNonce((n) => n + 1)} />
            </View>
          )}
        </Glass>
        <Skeleton height={520} />
      </>
    );
  } else if (sections.length && sectionError) {
    body = <ErrorState message={sectionError} onRetry={() => {
      setSectionCounts((prev) => { const next = { ...prev }; if (sectionId) delete next[sectionId]; return next; });
      setSectionError(''); setSectionNonce((n) => n + 1);
    }} />;
  } else if (textMode) {
    body = <ReaderTextPage url={url} page={page} serverPage={serverPage(page)} section={sectionId} />;
  } else if (pageCount === 0) {
    body = (
      <EmptyState title="No pages reported"
        body="The reader found this document but reported zero pages, so there is nothing honest to display. Try downloading it instead." />
    );
  } else {
    const baseW = Math.min(layout.width - (layout.desktop ? 460 : 40), 860);
    const pageW = Math.max(240, baseW * zoom);
    body = (
      <View
        onTouchMove={(e) => {
          const touches = e.nativeEvent.touches;
          if (touches.length === 2) {
            const dx = touches[0].pageX - touches[1].pageX;
            const dy = touches[0].pageY - touches[1].pageY;
            const dist = Math.hypot(dx, dy);
            if (!pinch.current) pinch.current = { dist, zoom };
            else {
              const next = pinch.current.zoom * (dist / Math.max(pinch.current.dist, 1));
              setZoom(Math.max(0.6, Math.min(2.6, +next.toFixed(2))));
            }
          }
        }}
        onTouchEnd={() => { pinch.current = null; }}
      >
        {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => {
          const near = Math.abs(n - page) <= 3;
          const h = pageW * (ratios.current[n] ?? 1.414);
          return (
            <View
              key={n}
              onLayout={(e) => { offsets.current[n - 1] = e.nativeEvent.layout.y; }}
              style={{ alignItems: 'center', marginBottom: 16 }}
            >
              <View style={[styles.pageSheet, { width: pageW, minHeight: h, borderColor: t.border }]}>
                {near ? (
                  <Image
                    source={{ uri: pageImageUrl(url, serverPage(n), pageW * 1.6, sections.length ? sectionId : null) }}
                    style={{ width: pageW, height: h }}
                    resizeMode="contain"
                    accessibilityLabel={`Page ${n} of ${pageCount}`}
                    onLoad={(e) => {
                      const src = e.nativeEvent.source;
                      if (src?.width && src?.height) {
                        const ratio = src.height / src.width;
                        if (Math.abs(ratio - (ratios.current[n] ?? 0)) > 0.01) {
                          ratios.current[n] = ratio; force((v) => v + 1);
                        }
                      }
                    }}
                  />
                ) : (
                  <View style={{ height: h, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.faint }}>Page {n}</Text>
                  </View>
                )}
              </View>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.faint, marginTop: 6 }}>
                {n} / {pageCount}
              </Text>
            </View>
          );
        })}
      </View>
    );
  }

  /* Desktop two-pane: control rail (contents + bookmarks) beside pages. */
  const rail = layout.desktop && data?.kind === 'pdf' && pageCount > 0 && (
    <View style={{ width: 240, gap: 12 }}>
      <Glass style={{ padding: 16, gap: 10 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 15, color: t.ink }}>Pages</Text>
        <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {Array.from({ length: Math.min(pageCount, 120) }, (_, i) => i + 1).map((n) => (
              <Press key={n} onPress={() => jumpTo(n)} label={`Go to page ${n}`}>
                <View style={[styles.pageChip, {
                  backgroundColor: n === page ? t.mint : t.chip, borderColor: t.border,
                }]}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: n === page ? t.onAccent : t.ink }}>{n}</Text>
                </View>
              </Press>
            ))}
          </View>
          {pageCount > 120 && (
            <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted, marginTop: 8 }}>
              Showing first 120 — use “Go to…” for later pages.
            </Text>
          )}
        </ScrollView>
      </Glass>
      <Glass style={{ padding: 16, gap: 8 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 15, color: t.ink }}>Bookmarked pages</Text>
        {bookmarks.items.filter((b) => b.kind === 'page' && b.url === url).length === 0 ? (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            Tap the bookmark button to pin the page you are on.
          </Text>
        ) : bookmarks.items.filter((b) => b.kind === 'page' && b.url === url).map((b) => (
          <Press key={b.id} onPress={() => b.page && jumpTo(b.page)} label={`Bookmarked page ${b.page}`}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: t.mint, paddingVertical: 4 }}>
              Page {b.page}
            </Text>
          </Press>
        ))}
      </Glass>
      {attribution ? (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint, lineHeight: 18 }}>
          {attribution}. Pages are rendered by Success Squad from the source document.
        </Text>
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView
        ref={scrollRef}
        onScroll={onPagesScroll}
        scrollEventThrottle={32}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: 18, paddingHorizontal: layout.desktop ? 36 : 20,
          paddingBottom: layout.mobile ? 215 : 155, maxWidth: 1320, width: '100%', alignSelf: 'center',
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <Press onPress={nav.pop} label="Go back">
            <Glass style={styles.backBtn}><ChevronLeft size={22} color={t.ink} /></Glass>
          </Press>
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: layout.desktop ? 26 : 22, color: t.ink }}>
              Reading
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>{title}</Text>
          </View>
        </View>
        {toolbar}
        {sections.length > 0 && (
          <View style={{ marginTop: 14 }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.muted, marginBottom: 8 }}>
              Chapters · download saves the open chapter
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
              {sections.map((sec) => {
                const count = sectionCounts[sec.id] ?? sec.pageCount;
                return (
                  <Chip key={sec.id}
                    label={count ? `${sec.title} · ${count}p` : sec.title}
                    active={sec.id === sectionId}
                    onPress={() => setSectionId(sec.id)} />
                );
              })}
            </ScrollView>
          </View>
        )}
        <View style={{ height: 14 }} />
        {rail ? (
          <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}
            onLayout={(e) => { bodyY.current = e.nativeEvent.layout.y; }}>
            {rail}
            <View style={{ flex: 1 }}>{body}</View>
          </View>
        ) : (
          <View onLayout={(e) => { bodyY.current = e.nativeEvent.layout.y; }}>{body}</View>
        )}
        {attribution && !rail ? (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint, marginTop: 6, lineHeight: 18 }}>
            {attribution}. Pages are rendered inside Success Squad from the source document — no redirect out.
          </Text>
        ) : null}
      </ScrollView>
      {pager && (
        <View style={[styles.pagerWrap, { bottom: layout.mobile ? 108 : 18 }]} pointerEvents="box-none">{pager}</View>
      )}
    </View>
  );
}

function ReaderTextPage({ url, page, serverPage, section }: { url: string; page: number; serverPage: number; section?: string | null }) {
  const { t } = useStore();
  const text = useFetch(async () => {
    const r = await fapi<{ text?: string; content?: string } | string>(
      `/api/reader/text?url=${enc(url)}&n=${serverPage}${section ? `&section=${enc(section)}` : ''}`);
    const body = typeof r === 'string' ? r : (r.text ?? r.content ?? '');
    return body;
  }, [url, serverPage, section]);
  if (text.loading) return <Skeleton height={420} />;
  if (text.error) return <ErrorState message={text.error} onRetry={text.retry} />;
  if (!text.data?.trim()) {
    return (
      <EmptyState title={`No extractable text on page ${page}`}
        body="This page may be a scanned image. Switch back to page images to read it as printed." />
    );
  }
  return (
    <Glass style={{ padding: 24 }}>
      <Text selectable style={{ fontFamily: FONT_BODY, fontSize: 16, color: t.ink, lineHeight: 27 }}>
        {text.data}
      </Text>
    </Glass>
  );
}

/* =====================================================================
   GLOBAL SEARCH — /api/search first; if that endpoint is not live yet
   (404), the same grouped results are composed from the existing
   books/papers/questions/chapters endpoints and labelled as such.
   ===================================================================== */
interface SearchGroups {
  books: Book[]; papers: Paper[]; questions: Question[];
  chapters: { subject: string; title: string }[];
  viaFallback: boolean;
}
async function runSearch(q: string, classLevel: number): Promise<SearchGroups> {
  try {
    const r = await fapi<Record<string, unknown>>(`/api/search?q=${enc(q)}&class=${classLevel}`);
    const groups: SearchGroups = {
      books: asArray<Book>(r, 'books'),
      papers: asArray<Paper>(r, 'papers'),
      questions: asArray<Question>(r, 'questions'),
      chapters: asArray<{ subject: string; title: string }>(r, 'chapters'),
      viaFallback: false,
    };
    // Flat {results:[{kind,...}]} shape, if that is what ships.
    const flat = asArray<Record<string, unknown>>(r, 'results');
    if (!groups.books.length && !groups.papers.length && flat.length) {
      flat.forEach((item) => {
        const kind = String(item.kind ?? item.type ?? '');
        if (kind === 'book') groups.books.push(item as unknown as Book);
        else if (kind === 'paper') groups.papers.push(item as unknown as Paper);
        else if (kind === 'question') groups.questions.push(item as unknown as Question);
        else if (kind === 'chapter') groups.chapters.push(item as unknown as { subject: string; title: string });
      });
    }
    groups.books = groups.books.filter((b) => !isExcluded(b.title) && !isExcluded(b.subject));
    groups.papers = groups.papers.filter((p) => !isExcluded(p.title) && !isExcluded(p.subject));
    groups.questions = groups.questions.filter((x) => !isExcluded(x.question_en));
    return groups;
  } catch (e) {
    if (!(e instanceof FeatureApiError) || e.status !== 404) throw e;
  }
  const [books, papers, questions, chapters] = await Promise.all([
    fapi<{ items?: Book[]; books?: Book[] }>(
      `/api/books?class=${classLevel}&q=${enc(q)}&per=12`)
      .then((r) => ({ books: (r.books ?? r.items ?? []).filter(
        (b) => !isExcluded(b.title) && !isExcluded(b.subject)) }))
      .catch(() => ({ books: [] as Book[] })),
    api.papers({ class: classLevel, q, per: 12 }).catch(() => ({ items: [] as Paper[], total: 0 })),
    fapi<{ items?: Question[] }>(`/api/questions?class=${classLevel}&q=${enc(q)}&per=8`)
      .then((r) => ({ items: (r.items ?? []).filter((x) => !isExcluded(x.question_en)) }))
      .catch(() => ({ items: [] as Question[] })),
    api.chapters(classLevel).catch(() => []),
  ]);
  const needle = q.toLowerCase();
  const hit = (s?: string) => !!s && s.toLowerCase().includes(needle);
  return {
    books: books.books.slice(0, 12),
    papers: papers.items.slice(0, 12),
    questions: questions.items.slice(0, 8),
    chapters: chapters.filter((c) => hit(c.title) || hit(c.subject)).slice(0, 8),
    viaFallback: true,
  };
}

export function SearchScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [openQ, setOpenQ] = useState<string | null>(null);
  const [kind, setKind] = useState<'all' | 'books' | 'papers' | 'chapters' | 'questions'>('all');
  useEffect(() => {
    const id = setTimeout(() => setSubmitted(query.trim()), 450);
    return () => clearTimeout(id);
  }, [query]);
  const results = useFetch(
    () => (submitted.length >= 2
      ? runSearch(submitted, profile.classLevel)
      : Promise.resolve(null)),
    [submitted, profile.classLevel]);
  const g = results.data;
  const total = g ? g.books.length + g.papers.length + g.questions.length + g.chapters.length : 0;

  const row = (key: string, Icon: LucideIcon, title: string, sub: string, go: () => void, i: number) => (
    <Rise key={key} index={i % 8}>
      <Press onPress={go} label={title} shine>
        <Glass style={styles.rowCard}>
          <Icon size={24} color={t.mint} />
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, lineHeight: 20 }}>{title}</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>{sub}</Text>
          </View>
          <ChevronRight size={18} color={t.faint} />
        </Glass>
      </Press>
    </Rise>
  );

  return (
    <Screen title="Search" subtitle={`Books, papers, questions and chapters for Class ${profile.classLevel}.`}
      onBack={nav.pop} onRefresh={results.refresh} refreshing={results.refreshing}>
      <Field label="Search everything" value={query} onChangeText={setQuery}
        placeholder="e.g. fractions, photosynthesis, 2025 paper" returnKeyType="search"
        autoFocus onSubmitEditing={() => setSubmitted(query.trim())} />
      <View style={[styles.wrapRow, { marginBottom: 16 }]}>
        {([['all', 'All'], ['books', 'Books'], ['papers', 'Papers'],
          ['chapters', 'Chapters'], ['questions', 'Questions']] as const).map(([value, label]) => (
          <Chip key={value} label={label} active={kind === value} onPress={() => setKind(value)} />
        ))}
      </View>
      {submitted.length < 2 && (
        <EmptyState title="Type at least two letters"
          body="Try a chapter name, a topic, a subject, or a paper year. Results group by books, papers, questions and chapters." />
      )}
      {submitted.length >= 2 && results.loading && <><Skeleton /><Skeleton /><Skeleton /></>}
      {submitted.length >= 2 && results.error && (
        <ErrorState message={results.error} onRetry={results.retry} />
      )}
      {g && !results.loading && total === 0 && (
        <EmptyState title={`Nothing matched “${submitted}”`}
          body="Try a shorter word, check the spelling, or browse Books and Sample papers directly."
          actionLabel="Clear search"
          onAction={() => { setQuery(''); setSubmitted(''); setKind('all'); }} />
      )}
      {g && total > 0 && (
        <>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 4 }}>
            {total} result{total === 1 ? '' : 's'} for “{submitted}”
            {g.viaFallback ? ' · library search (global search endpoint not live yet)' : ''}
          </Text>
          {kind !== 'all' && g[kind].length === 0 && (
            <EmptyState title={`No ${kind} matched “${submitted}”`}
              body="Other groups may have matches — switch back to All to see everything."
              actionLabel="Show all results" onAction={() => setKind('all')} />
          )}
          {(kind === 'all' || kind === 'books') && g.books.length > 0 && <SectionTitle>Books</SectionTitle>}
          {(kind === 'all' || kind === 'books') && g.books.map((b, i) => row(`b-${b.id}`, BookOpen, b.title,
            [b.subject, b.author, `Class ${b.class}`].filter(Boolean).join(' · '),
            () => nav.push({ name: 'book', book: b }), i))}
          {(kind === 'all' || kind === 'papers') && g.papers.length > 0 && <SectionTitle>Sample papers</SectionTitle>}
          {(kind === 'all' || kind === 'papers') && g.papers.map((p, i) => row(`p-${p.url}-${i}`, FileText, p.title,
            [p.subject, p.year, p.type, p.source].filter(Boolean).join(' · '),
            () => nav.push({ name: 'reader', title: p.title, url: p.url, kind: 'paper', source: p.source }), i))}
          {(kind === 'all' || kind === 'chapters') && g.chapters.length > 0 && <SectionTitle>Chapters</SectionTitle>}
          {(kind === 'all' || kind === 'chapters') && g.chapters.map((c, i) => row(`c-${c.subject}-${c.title}`, subjectIcon(c.subject), c.title,
            c.subject, () => nav.push({ name: 'subject', subject: c.subject }), i))}
          {(kind === 'all' || kind === 'questions') && g.questions.length > 0 && <SectionTitle>Questions</SectionTitle>}
          {(kind === 'all' || kind === 'questions') && g.questions.map((q, i) => (
            <Rise key={`q-${q.id}`} index={i % 8}>
              <Press onPress={() => setOpenQ(openQ === q.id ? null : q.id)} label={q.question_en}>
                <Glass style={[styles.rowCard, { alignItems: 'flex-start' }]}>
                  <Sparkles size={22} color={t.coral} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: t.ink, lineHeight: 20 }}>{q.question_en}</Text>
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted, marginTop: 3 }}>
                      {q.subject} · {q.chapter} · tap to {openQ === q.id ? 'hide' : 'reveal'} answer
                    </Text>
                    {openQ === q.id && (
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.mint, marginTop: 8, lineHeight: 20 }}>
                        {q.options_en?.[q.answer_index] ?? 'Answer not attached'}
                        {q.explanation_en ? `\n${q.explanation_en}` : ''}
                      </Text>
                    )}
                  </View>
                </Glass>
              </Press>
            </Rise>
          ))}
        </>
      )}
    </Screen>
  );
}

/* =====================================================================
   LIBRARY — bookmarks, recently viewed, downloads in one place.
   ===================================================================== */
export function LibraryScreen({ nav }: { nav: Nav }) {
  const { t, user } = useStore();
  const [tab, setTab] = useState<'bookmarks' | 'recent' | 'downloads'>('bookmarks');
  const [syncNote, setSyncNote] = useState('');
  const bookmarks = useBookmarks();
  const recent = useRecent();
  const downloads = useLocalList<DownloadItem>(KEYS.downloads);

  useEffect(() => {
    syncList<BookmarkItem>(KEYS.bookmarks, '/api/bookmarks',
      (d) => asArray<BookmarkItem>(d, 'bookmarks')).then(setSyncNote);
  }, [user]);

  const openBookmark = (b: BookmarkItem) => {
    if (b.kind === 'book' && b.book) nav.push({ name: 'book', book: b.book });
    else if (b.url) {
      nav.push({
        name: 'reader', title: b.title, url: b.url,
        kind: b.kind === 'book' ? 'book' : 'paper', source: b.subject,
      });
    }
  };

  return (
    <Screen title="My library" subtitle="Bookmarks, recent reading and downloads."
      onBack={nav.pop}
      onRefresh={async () => { bookmarks.reload(); recent.reload(); downloads.reload(); }}>
      <View style={[styles.wrapRow, { marginBottom: 8 }]}>
        <Chip label={`Bookmarks (${bookmarks.items.length})`} active={tab === 'bookmarks'} onPress={() => setTab('bookmarks')} />
        <Chip label={`Recent (${recent.items.length})`} active={tab === 'recent'} onPress={() => setTab('recent')} />
        <Chip label={`Downloads (${downloads.items.length})`} active={tab === 'downloads'} onPress={() => setTab('downloads')} />
      </View>
      {syncNote ? (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint, marginBottom: 14 }}>{syncNote}</Text>
      ) : null}

      {tab === 'bookmarks' && (
        bookmarks.items.length === 0 ? (
          <EmptyState title="No bookmarks yet"
            body="Bookmark a book, a paper, or a single page while reading and it will wait for you here."
            actionLabel="Browse sample papers"
            onAction={() => nav.push({ name: 'papers' })} />
        ) : bookmarks.items.map((b, i) => (
          <Rise key={b.id} index={i % 8}>
            <Glass style={styles.rowCard}>
              <BookmarkCheck size={24} color={t.mint} />
              <Press onPress={() => openBookmark(b)} label={b.title} grow>
                <View>
                  <Text numberOfLines={2} style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, lineHeight: 20 }}>{b.title}</Text>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                    {b.kind === 'page' ? `Page ${b.page} · ` : `${b.kind} · `}
                    {new Date(b.at).toLocaleDateString('en-IN')}
                  </Text>
                </View>
              </Press>
              <Press onPress={() => { void removeBookmark(b.id); }} label={`Remove bookmark ${b.title}`}>
                <View style={styles.iconBtn}><Trash2 size={19} color={t.coral} /></View>
              </Press>
            </Glass>
          </Rise>
        ))
      )}

      {tab === 'recent' && (
        recent.items.length === 0 ? (
          <EmptyState title="Nothing read yet"
            body="Open any paper or book and it will appear here so you can jump straight back in."
            actionLabel="Browse books" onAction={() => nav.goTab('books')} />
        ) : recent.items.map((r, i) => (
          <Rise key={r.id} index={i % 8}>
            <Press onPress={() => nav.push({ name: 'reader', title: r.title, url: r.url, kind: r.kind, source: r.source })}
              label={r.title} shine>
              <Glass style={styles.rowCard}>
                <Clock3 size={24} color={t.ice} />
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={2} style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, lineHeight: 20 }}>{r.title}</Text>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                    {r.kind} · {new Date(r.at).toLocaleString('en-IN')}
                  </Text>
                </View>
                <ChevronRight size={18} color={t.faint} />
              </Glass>
            </Press>
          </Rise>
        ))
      )}

      {tab === 'downloads' && <DownloadsList items={downloads.items} />}
    </Screen>
  );
}

function DownloadsList({ items }: { items: DownloadItem[] }) {
  const { t } = useStore();
  if (items.length === 0) {
    return (
      <EmptyState title="No downloads yet"
        body="Use the download button in the reader and every file you save is listed here." />
    );
  }
  return (
    <>
      {items.map((d, i) => (
        <Rise key={d.id} index={i % 8}>
          <Press onPress={() => Linking.openURL(d.url).catch(() => {})} label={`Open download ${d.title}`} shine>
            <Glass style={styles.rowCard}>
              <Download size={24} color={t.coral} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={2} style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, lineHeight: 20 }}>{d.title}</Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                  Downloaded {new Date(d.at).toLocaleString('en-IN')}
                </Text>
              </View>
            </Glass>
          </Press>
        </Rise>
      ))}
    </>
  );
}

export function DownloadsScreen({ nav }: { nav: Nav }) {
  const downloads = useLocalList<DownloadItem>(KEYS.downloads);
  return (
    <Screen title="Downloads" subtitle="Files you saved from the reader." onBack={nav.pop}
      onRefresh={async () => downloads.reload()}>
      <DownloadsList items={downloads.items} />
    </Screen>
  );
}

/* =====================================================================
   FLASHCARDS — flip, know / don't know, deck progress.
   ===================================================================== */
interface DeckCard {
  id: string; subject: string; chapter: string;
  front: string; back: string; detail?: string;
}

export function FlashcardsScreen({ nav }: { nav: Nav }) {
  const { t, profile, lastSubject } = useStore();
  const layout = useLayout();
  const subjects = subjectsFor(profile.classLevel);
  const [subject, setSubject] = useState(subjects.includes(lastSubject) ? lastSubject : subjects[0]);
  const [deck, setDeck] = useState<DeckCard[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState(0);
  const [missed, setMissed] = useState<DeckCard[]>([]);
  const [deckNonce, setDeckNonce] = useState(0);
  // Chapter flashcards first (Classes 1-10 in-scope subjects, /api/flashcards);
  // other classes/subjects fall back to a question-bank deck.
  const data = useFetch(async (): Promise<DeckCard[]> => {
    try {
      const cards = await api.flashcards({ class: profile.classLevel, subject });
      if (cards.items.length > 0) {
        return cards.items.map((c) => ({
          id: c.id, subject: c.subject, chapter: c.chapterTitle,
          front: c.front, back: c.back,
        }));
      }
    } catch { /* fall through to question deck */ }
    const qs = await api.questions({ class: profile.classLevel, subject, per: 30 });
    return (qs.items ?? [])
      .filter((q) => q.options_en?.length >= 2)
      .map((q) => ({
        id: q.id, subject: q.subject, chapter: q.chapter,
        front: q.question_en, back: q.options_en[q.answer_index],
        detail: q.explanation_en,
      }));
  }, [profile.classLevel, subject]);

  useEffect(() => {
    const items = data.data ?? [];
    // Deterministic-ish shuffle per subject/day so the deck feels fresh
    // but does not reshuffle under the student's fingers.
    const seed = subject.length * 31 + new Date().getDate() + deckNonce * 101;
    const shuffled = [...items].sort((a, b) =>
      ((a.id.charCodeAt(0) * seed) % 97) - ((b.id.charCodeAt(0) * seed) % 97));
    setDeck(shuffled.slice(0, 15));
    setIndex(0); setFlipped(false); setKnown(0); setMissed([]);
  }, [data.data, subject, deckNonce]);

  const card = deck[index];
  const done = deck.length > 0 && index >= deck.length;
  const answer = (ok: boolean) => {
    if (!card) return;
    void recordAttempt({
      subject: card.subject, chapter: card.chapter, correct: ok, source: 'flashcard',
    });
    if (ok) setKnown((k) => k + 1);
    else setMissed((m) => [...m, card]);
    setFlipped(false);
    setIndex((i) => i + 1);
  };

  return (
    <Screen title="Flashcards" subtitle={`Class ${profile.classLevel} · flip, judge, move on.`}
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <View style={[styles.wrapRow, { marginBottom: 16 }]}>
        {subjects.map((s) => (
          <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
        ))}
      </View>
      {data.loading && <Skeleton height={320} />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && deck.length === 0 && (
        <EmptyState title="No cards for this pick yet"
          body={`There are no Class ${profile.classLevel} ${subject} flashcards or questions to build a deck from right now. Try another subject.`}
          actionLabel="Try again" onAction={data.retry} />
      )}
      {deck.length > 0 && !done && card && (
        <View style={{ maxWidth: layout.desktop ? 680 : undefined, alignSelf: 'center', width: '100%' }}>
          <View style={styles.mockMeta}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
              Card {index + 1} of {deck.length} · known {known}
            </Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
              {Math.round((index / deck.length) * 100)}%
            </Text>
          </View>
          <AnimatedBar progress={index / deck.length} />
          <View style={{ height: 16 }} />
          <Press onPress={() => setFlipped((f) => !f)} label={flipped ? 'Show question' : 'Reveal answer'}>
            <FlipCard
              flipped={flipped}
              height={layout.desktop ? 340 : 300}
              front={(
                <Glass strong style={styles.flashFace}>
                  <Layers size={26} color={t.ice} />
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.muted }}>
                    {card.subject} · {card.chapter}
                  </Text>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 19, color: t.ink, lineHeight: 28, textAlign: 'center' }}>
                    {card.front}
                  </Text>
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint }}>Tap to flip</Text>
                </Glass>
              )}
              back={(
                <Glass strong style={[styles.flashFace, { borderColor: t.mint }]}>
                  <Check size={26} color={t.mint} />
                  <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink, lineHeight: 28, textAlign: 'center' }}>
                    {card.back}
                  </Text>
                  {card.detail ? (
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21, textAlign: 'center' }}>
                      {card.detail}
                    </Text>
                  ) : null}
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.faint }}>Tap to flip back</Text>
                </Glass>
              )}
            />
          </Press>
          <View style={{ height: 16 }} />
          {flipped ? (
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton coral label="Don't know yet" onPress={() => answer(false)} />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton label="I know this" onPress={() => answer(true)} />
              </View>
            </View>
          ) : (
            <PrimaryButton label="Reveal answer" onPress={() => setFlipped(true)} />
          )}
        </View>
      )}
      {done && (
        <Glass strong style={{ padding: 26, alignItems: 'center', gap: 12 }}>
          <ProgressRing progress={deck.length ? known / deck.length : 0} size={110}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>
              {known}/{deck.length}
            </Text>
          </ProgressRing>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>Deck done</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, textAlign: 'center', lineHeight: 21 }}>
            {missed.length === 0
              ? 'Every card known. Pick another subject and keep the streak alive.'
              : `${missed.length} card${missed.length === 1 ? '' : 's'} to revisit: ${[...new Set(missed.map((m) => m.chapter))].join(', ')}.`}
          </Text>
          <View style={{ alignSelf: 'stretch', gap: 10 }}>
            {missed.length > 0 && (
              <PrimaryButton label={`Retry the ${missed.length} missed`}
                onPress={() => { setDeck(missed); setMissed([]); setKnown(0); setIndex(0); setFlipped(false); }} />
            )}
            <PrimaryButton label="New deck" onPress={() => setDeckNonce((n) => n + 1)} />
          </View>
        </Glass>
      )}
    </Screen>
  );
}

/* =====================================================================
   DAILY CHALLENGE — same 5 questions for everyone in the class today,
   picked by a date seed from the real question bank.
   ===================================================================== */
const dayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
function seedOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}
async function dailyQuestions(classLevel: number): Promise<Question[]> {
  const head = await api.questions({ class: classLevel, per: 1 });
  const total = head.total;
  if (!total) return [];
  const per = 5;
  const pages = Math.max(1, Math.floor(total / per));
  const page = (seedOf(`${dayKey()}-class-${classLevel}`) % pages) + 1;
  const r = await api.questions({ class: classLevel, per, page });
  return r.items.filter((q) => q.options_en?.length >= 2);
}

export function DailyChallengeScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [savedScore, setSavedScore] = useState<number | null>(null);
  const data = useFetch(() => dailyQuestions(profile.classLevel), [profile.classLevel]);
  const items = data.data ?? [];
  const finished = items.length > 0 && index >= items.length;

  useEffect(() => {
    AsyncStorage.getItem(KEYS.daily).then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw) as { day: string; score: number };
      if (parsed.day === dayKey()) setSavedScore(parsed.score);
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (finished) {
      setSavedScore((prev) => {
        const best = Math.max(prev ?? 0, score);
        AsyncStorage.setItem(KEYS.daily, JSON.stringify({ day: dayKey(), score: best })).catch(() => {});
        return best;
      });
    }
  }, [finished, score]);

  return (
    <Screen title="Daily challenge"
      subtitle={`${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })} · 5 questions · Class ${profile.classLevel}`}
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {data.loading && <Skeleton height={280} />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && items.length === 0 && (
        <EmptyState title="No challenge today"
          body={`The Class ${profile.classLevel} question bank is empty right now, so there is no honest challenge to set.`}
          actionLabel="Try again" onAction={data.retry} />
      )}
      {items.length > 0 && !finished && items[index] && (
        <>
          <View style={styles.mockMeta}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
              Question {index + 1} of {items.length}
              {savedScore !== null ? ` · today's best ${savedScore}/${items.length}` : ''}
            </Text>
            <CalendarDays size={18} color={t.coral} />
          </View>
          <AnimatedBar progress={answered / items.length} color={t.coral} />
          <View style={{ height: 14 }} />
          <QuestionCard
            key={items[index].id}
            q={items[index]}
            onAnswered={(ok) => {
              setAnswered((a) => a + 1);
              if (ok) setScore((s) => s + 1);
              void recordAttempt({
                subject: items[index].subject, chapter: items[index].chapter,
                correct: ok, source: 'daily',
              });
            }}
          />
          <View style={{ height: 14 }} />
          <PrimaryButton
            label={index + 1 === items.length ? 'Finish challenge' : 'Next question'}
            onPress={() => setIndex((i) => i + 1)} />
        </>
      )}
      {finished && (
        <Glass strong style={{ padding: 26, alignItems: 'center', gap: 12 }}>
          <ProgressRing progress={items.length ? score / items.length : 0} size={120} color={t.coral}>
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: t.ink }}>{score}/{items.length}</Text>
          </ProgressRing>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink }}>
            {score === items.length ? 'Perfect day.' : score >= 3 ? 'Strong day.' : 'Day banked.'}
          </Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, textAlign: 'center', lineHeight: 21 }}>
            Come back tomorrow for a fresh five. Your answers already count toward Progress.
          </Text>
          <View style={{ alignSelf: 'stretch' }}>
            <PrimaryButton label="See my progress" onPress={() => nav.push({ name: 'progress' })} />
          </View>
        </Glass>
      )}
    </Screen>
  );
}

/* =====================================================================
   PROGRESS — local attempts always; /api/progress merged when signed in.
   ===================================================================== */
export function progressStats(attempts: Attempt[]) {
  const total = attempts.length;
  const correct = attempts.filter((a) => a.correct).length;
  const bySubject = new Map<string, { total: number; correct: number }>();
  attempts.forEach((a) => {
    const row = bySubject.get(a.subject) ?? { total: 0, correct: 0 };
    row.total += 1;
    if (a.correct) row.correct += 1;
    bySubject.set(a.subject, row);
  });
  const days = new Set(attempts.map((a) => new Date(a.at).toDateString()));
  let streak = 0;
  const cursor = new Date();
  if (!days.has(cursor.toDateString())) cursor.setDate(cursor.getDate() - 1);
  while (days.has(cursor.toDateString())) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return {
    total, correct,
    accuracy: total ? correct / total : 0,
    streak,
    subjects: [...bySubject.entries()]
      .map(([subject, r]) => ({ subject, ...r, accuracy: r.total ? r.correct / r.total : 0 }))
      .sort((a, b) => b.total - a.total),
  };
}

export function ProgressScreen({ nav }: { nav: Nav }) {
  const { t, user, profile } = useStore();
  const layout = useLayout();
  const attempts = useAttempts();
  const [syncNote, setSyncNote] = useState('');
  useEffect(() => {
    syncList<Attempt>(KEYS.attempts, '/api/progress',
      (d) => asArray<Attempt>(d, 'attempts').length
        ? asArray<Attempt>(d, 'attempts')
        : asArray<Attempt>(d, 'progress')).then(setSyncNote);
  }, [user]);
  const stats = useMemo(() => progressStats(attempts.items), [attempts.items]);
  const insights = useMemo(() => computeInsights(attempts.items), [attempts.items]);
  const report = useMemo(() => buildProgressReport(attempts.items), [attempts.items]);
  const [reportNote, setReportNote] = useState('');
  const maxDay = Math.max(1, ...insights.trend.map((d) => d.total));

  return (
    <Screen title="Progress" subtitle="Every practice, mock, flashcard, daily, revision and paper answer counts."
      onBack={nav.pop} onRefresh={async () => attempts.reload()}>
      {syncNote ? (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint, marginBottom: 14 }}>{syncNote}</Text>
      ) : null}
      {attempts.ready && stats.total === 0 ? (
        <EmptyState title="No attempts yet"
          body="Answer a few practice questions or take today's challenge and your accuracy, streak and subject bars will grow here."
          actionLabel="Start today's challenge"
          onAction={() => nav.push({ name: 'daily' })} />
      ) : (
        <>
          <View style={{ flexDirection: layout.mobile ? 'column' : 'row', gap: 14 }}>
            <Glass strong style={[styles.statHero, { flex: 1 }]}>
              <ProgressRing progress={stats.accuracy} size={118}>
                <AnimatedCounter value={Math.round(stats.accuracy * 100)}
                  format={(n) => `${Math.round(n)}%`}
                  style={{ fontFamily: FONT_DISPLAY, fontSize: 24, color: t.ink }} />
              </ProgressRing>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>Overall accuracy</Text>
            </Glass>
            <Glass style={[styles.statHero, { flex: 1 }]}>
              <Flame size={34} color={t.coral} />
              <AnimatedCounter value={stats.streak}
                style={{ fontFamily: FONT_DISPLAY, fontSize: 34, color: t.ink }} />
              <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
                day streak
              </Text>
            </Glass>
            <Glass style={[styles.statHero, { flex: 1 }]}>
              <Sparkles size={34} color={t.ice} />
              <AnimatedCounter value={stats.total}
                style={{ fontFamily: FONT_DISPLAY, fontSize: 34, color: t.ink }} />
              <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
                questions attempted · {stats.correct} correct
              </Text>
            </Glass>
          </View>
          <SectionTitle>Accuracy by subject</SectionTitle>
          {stats.subjects.map((s, i) => (
            <Rise key={s.subject} index={i}>
              <Glass style={{ padding: 16, marginBottom: 12, gap: 10 }}>
                <View style={styles.mockMeta}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    {React.createElement(subjectIcon(s.subject), { size: 20, color: t.mint })}
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>{s.subject}</Text>
                  </View>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
                    {s.correct}/{s.total} · {Math.round(s.accuracy * 100)}%
                  </Text>
                </View>
                <AnimatedBar progress={s.accuracy}
                  color={s.accuracy >= 0.7 ? t.mint : s.accuracy >= 0.4 ? t.ice : t.coral} />
              </Glass>
            </Rise>
          ))}
          <SectionTitle>Insights</SectionTitle>
          <Glass style={{ padding: 16, marginBottom: 12, gap: 12 }}>
            <View style={styles.mockMeta}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
                Last 14 days
              </Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
                {insights.activeDays30} active days in 30
                {insights.weekDeltaPoints !== null
                  ? ` · ${insights.weekDeltaPoints >= 0 ? '+' : ''}${insights.weekDeltaPoints} pts vs last week`
                  : ''}
              </Text>
            </View>
            <View
              accessible
              accessibilityLabel={`Daily attempts for the last 14 days. ${insights.trend.filter((d) => d.total > 0).length} active days.`}
              style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 72 }}>
              {insights.trend.map((d) => (
                <View key={d.day} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                  <View style={{
                    width: '100%', borderRadius: 4,
                    height: d.total ? 10 + (d.total / maxDay) * 48 : 4,
                    backgroundColor: d.total === 0 ? t.border
                      : d.accuracy >= 0.7 ? t.mint : d.accuracy >= 0.4 ? t.ice : t.coral,
                  }} />
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 9, color: t.faint }}>
                    {Number(d.day.slice(8))}
                  </Text>
                </View>
              ))}
            </View>
            {insights.sources.map((s) => (
              <View key={s.source} style={styles.mockMeta}>
                <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.ink, textTransform: 'capitalize' }}>
                  {s.source}
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
                  {s.correct}/{s.total} · {Math.round(s.accuracy * 100)}%
                </Text>
              </View>
            ))}
            {insights.mockSessions.length > 0 && (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
                {`Mock sittings: ${insights.mockSessions.length} · latest ${
                  Math.round(insights.mockSessions[insights.mockSessions.length - 1].accuracy * 100)
                }% (${insights.mockSessions[insights.mockSessions.length - 1].correct}/${
                  insights.mockSessions[insights.mockSessions.length - 1].total})`}
              </Text>
            )}
          </Glass>
          {insights.weakChapters.length > 0 && (
            <>
              <SectionTitle>Focus next</SectionTitle>
              {insights.weakChapters.map((c) => (
                <Glass key={`${c.subject}-${c.chapter}`} style={styles.rowCard}>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 14, color: t.ink }}>
                      {c.subject} · {c.chapter}
                    </Text>
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                      {c.correct}/{c.total} correct · {Math.round(c.accuracy * 100)}%
                    </Text>
                  </View>
                  <Press label={`Revise ${c.chapter}`}
                    onPress={() => nav.push({ name: 'notes', subject: c.subject, chapter: c.chapter })}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.mint }}>Revise</Text>
                  </Press>
                </Glass>
              ))}
              <Press label="Open weak-topic revision"
                onPress={() => nav.push({ name: 'revision' })}
                style={{ alignSelf: 'flex-start', marginBottom: 8 }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.ice }}>
                  Practice weak topics →
                </Text>
              </Press>
            </>
          )}
          <SectionTitle>Progress report</SectionTitle>
          <Glass style={{ padding: 16, marginBottom: 12, gap: 10 }}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, lineHeight: 19 }}>
              {`${report.totalAttempts} attempted · ${report.totalCorrect} correct · ${Math.round(report.accuracy * 100)}% accuracy · ${report.activeDays30} active days in 30`}
            </Text>
            {report.nextSteps.map((step, i) => (
              <Text key={step} style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.ink, lineHeight: 19 }}>
                {`${i + 1}. ${step}`}
              </Text>
            ))}
            <PrimaryButton label="Copy / share report"
              onPress={() => {
                void copyOrShare(
                  formatProgressReport(report, {
                    name: profile.name || undefined,
                    classLevel: profile.classLevel,
                  }),
                  'Success Squad progress report',
                ).then(setReportNote);
              }} />
            {reportNote ? (
              <Text accessibilityLiveRegion="polite"
                style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                {reportNote}
              </Text>
            ) : null}
          </Glass>
          <SectionTitle>Recent activity</SectionTitle>
          {attempts.items.slice(0, 10).map((a) => (
            <Glass key={a.id} style={styles.rowCard}>
              {a.correct
                ? <Check size={20} color={t.mint} />
                : <X size={20} color={t.coral} />}
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 14, color: t.ink }}>
                  {a.subject} · {a.chapter}
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                  {a.source} · {new Date(a.at).toLocaleString('en-IN')}
                </Text>
              </View>
            </Glass>
          ))}
        </>
      )}
    </Screen>
  );
}

/* =====================================================================
   NOTES — per chapter, local-first with account sync.
   ===================================================================== */
export function NotesScreen({ nav, subject: initialSubject, chapter: initialChapter }: {
  nav: Nav; subject?: string; chapter?: string;
}) {
  const { t, profile, user } = useStore();
  const subjects = subjectsFor(profile.classLevel);
  const [subject, setSubject] = useState(
    initialSubject && subjects.includes(initialSubject) ? initialSubject : subjects[0]);
  const [chapter, setChapter] = useState(initialChapter ?? '');
  const [draft, setDraft] = useState('');
  const [syncNote, setSyncNote] = useState('');
  const notes = useLocalList<NoteItem>(KEYS.notes);
  const apiSubject = subject === 'EVS' ? 'Environmental Studies' : subject;
  const chapters = useFetch(
    () => api.chapters(profile.classLevel, apiSubject),
    [profile.classLevel, apiSubject]);
  // Chapter revision notes (Classes 1-10 in-scope subjects) for the picked chapter.
  const revision = useFetch(
    () => (chapter
      ? api.chapterNotes({ class: profile.classLevel, subject, chapter })
      : Promise.resolve({ total: 0, totalFlashcards: 0, items: [] })),
    [profile.classLevel, subject, chapter]);

  useEffect(() => {
    syncList<NoteItem>(KEYS.notes, '/api/notes',
      (d) => asArray<NoteItem>(d, 'notes')).then(setSyncNote);
  }, [user]);
  useEffect(() => {
    if (!chapter && chapters.data?.length) setChapter(chapters.data[0].title);
  }, [chapters.data, chapter]);

  const mine = notes.items.filter(
    (n) => n.subject === subject && (!chapter || n.chapter === chapter));

  return (
    <Screen title="Notes" subtitle="Your own words, chapter by chapter." onBack={nav.pop}
      onRefresh={async () => { notes.reload(); await chapters.refresh(); }}>
      <View style={[styles.wrapRow, { marginBottom: 14 }]}>
        {subjects.map((s) => (
          <Chip key={s} label={s} active={subject === s}
            onPress={() => { setSubject(s); setChapter(''); }} />
        ))}
      </View>
      {chapters.loading && <Skeleton height={60} />}
      {chapters.error && <ErrorState message={chapters.error} onRetry={chapters.retry} />}
      {chapters.data && chapters.data.length > 0 && (
        <View style={[styles.wrapRow, { marginBottom: 16 }]}>
          {chapters.data.map((c) => (
            <Chip key={`${c.bookTitle ?? ''}-${c.n ?? ''}-${c.title}`} label={c.title} active={chapter === c.title}
              onPress={() => setChapter(c.title)} />
          ))}
        </View>
      )}
      {chapters.data && chapters.data.length === 0 && (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginBottom: 14 }}>
          No published chapter list for {subject} yet — notes will file under the subject itself.
        </Text>
      )}
      {chapter ? (
        <>
          <SectionTitle>{`Revision notes · ${chapter}`}</SectionTitle>
          {revision.loading && <Skeleton height={120} />}
          {!revision.loading && (revision.data?.items.length ?? 0) === 0 && (
            <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginBottom: 14, lineHeight: 19 }}>
              Revision notes cover every chapter in Classes 1–10, including
              Art and Physical Education. If this chapter shows none, it may
              still be loading — your own notes below work for every chapter.
            </Text>
          )}
          {revision.data?.items.map((note) => (
            <Glass key={note.id} style={{ padding: 18, marginBottom: 14 }}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.coral }}>
                {`Class ${note.class} · ${note.subject} · Chapter ${note.chapter} · ${note.book}`}
              </Text>
              <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink, marginVertical: 6 }}>
                {note.title}
              </Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
                {note.summary}
              </Text>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, marginTop: 14, marginBottom: 6 }}>
                Key points
              </Text>
              {note.keyPoints.map((k) => (
                <Text key={k} style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 21 }}>
                  {`•  ${k}`}
                </Text>
              ))}
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, marginTop: 14, marginBottom: 6 }}>
                Important terms & formulas
              </Text>
              {note.terms.map((term) => (
                <Text key={term.term} style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
                  <Text style={{ fontFamily: FONT_SEMI, color: t.mint }}>{term.term}</Text>
                  {` — ${term.meaning}`}
                </Text>
              ))}
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, marginTop: 14, marginBottom: 6 }}>
                Common exam traps
              </Text>
              {note.traps.map((trap) => (
                <Text key={trap} style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.coral, lineHeight: 21 }}>
                  {`•  ${trap}`}
                </Text>
              ))}
              <Press onPress={() => nav.push({ name: 'flashcards' })}
                label={`Flashcards for ${note.title}`}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.mint, paddingTop: 12 }}>
                  {`Revise with ${note.flashcards.length} flashcards for this chapter →`}
                </Text>
              </Press>
            </Glass>
          ))}
        </>
      ) : null}
      <SectionTitle>Your notes</SectionTitle>
      <Glass style={{ padding: 18 }}>
        <Field label={`New note${chapter ? ` · ${chapter}` : ''}`} value={draft}
          onChangeText={setDraft} placeholder="Write it the way you will remember it…"
          multiline numberOfLines={4} textAlignVertical="top" />
        <PrimaryButton label="Save note" disabled={!draft.trim()}
          onPress={async () => {
            await saveNote({
              subject, chapter: chapter || subject,
              classLevel: profile.classLevel, text: draft.trim(),
            });
            setDraft('');
          }} />
        {syncNote ? (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint, marginTop: 10 }}>{syncNote}</Text>
        ) : null}
      </Glass>
      <SectionTitle>{chapter ? `Notes · ${chapter}` : 'Your notes'}</SectionTitle>
      {mine.length === 0 ? (
        <EmptyState title="No notes here yet"
          body="One line in your own words beats re-reading a page. Write the first one above." />
      ) : mine.map((n, i) => (
        <Rise key={n.id} index={i % 8}>
          <Glass style={[styles.rowCard, { alignItems: 'flex-start' }]}>
            <NotebookPen size={22} color={t.ice} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.ink, lineHeight: 22 }}>{n.text}</Text>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted, marginTop: 5 }}>
                {n.chapter} · {new Date(n.at).toLocaleString('en-IN')}
              </Text>
            </View>
            <Press onPress={() => { void removeNote(n.id); }} label="Delete note">
              <View style={styles.iconBtn}><Trash2 size={19} color={t.coral} /></View>
            </Press>
          </Glass>
        </Rise>
      ))}
    </Screen>
  );
}

/* =====================================================================
   HOME WIDGETS
   ===================================================================== */
export function SearchBarButton({ nav }: { nav: Nav }) {
  const { t } = useStore();
  return (
    <Press onPress={() => nav.push({ name: 'search' })} label="Search everything" shine>
      <Glass style={styles.searchBar}>
        <Search size={21} color={t.muted} />
        <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.faint, flex: 1 }}>
          Search books, papers, chapters…
        </Text>
        <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: t.faint }}>⌘K</Text>
      </Glass>
    </Press>
  );
}

export function DailyChallengeCard({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const [best, setBest] = useState<number | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(KEYS.daily).then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw) as { day: string; score: number };
      if (parsed.day === dayKey()) setBest(parsed.score);
    }).catch(() => {});
  }, []);
  return (
    <Press onPress={() => nav.push({ name: 'daily' })} label="Daily challenge" shine tilt>
      <Glass strong style={[styles.widgetCard, { borderColor: t.coral }]}>
        <CalendarDays size={28} color={t.coral} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>Daily challenge</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            {best !== null
              ? `Today's score: ${best}/5. Replay to beat it, or come back tomorrow.`
              : 'Five fresh questions, same for your whole class today.'}
          </Text>
        </View>
        <ChevronRight size={20} color={t.faint} />
      </Glass>
    </Press>
  );
}

export function ProgressSummaryCard({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const attempts = useAttempts();
  const stats = useMemo(() => progressStats(attempts.items), [attempts.items]);
  return (
    <Press onPress={() => nav.push({ name: 'progress' })} label="Your progress" shine tilt>
      <Glass style={styles.widgetCard}>
        <ProgressRing progress={stats.accuracy} size={64} stroke={7}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.ink }}>
            {stats.total ? `${Math.round(stats.accuracy * 100)}%` : '—'}
          </Text>
        </ProgressRing>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>Your progress</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            {stats.total
              ? `${stats.total} attempted · ${stats.streak} day streak`
              : 'Answer your first question to start the ring.'}
          </Text>
        </View>
        <ChevronRight size={20} color={t.faint} />
      </Glass>
    </Press>
  );
}

export function RecentRow({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const recent = useRecent();
  if (!recent.ready || recent.items.length === 0) return null;
  return (
    <>
      <SectionTitle>Continue reading</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, paddingRight: 4 }}>
        {recent.items.slice(0, 8).map((r, i) => (
          <Rise key={r.id} index={i}>
            <Press onPress={() => nav.push({ name: 'reader', title: r.title, url: r.url, kind: r.kind, source: r.source })}
              label={r.title} shine>
              <Glass style={styles.recentCard}>
                {r.kind === 'book'
                  ? <BookOpen size={24} color={t.mint} />
                  : <FileText size={24} color={t.ice} />}
                <Text numberOfLines={3} style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.ink, lineHeight: 18 }}>
                  {r.title}
                </Text>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 11, color: t.muted }}>
                  {new Date(r.at).toLocaleDateString('en-IN')}
                </Text>
              </Glass>
            </Press>
          </Rise>
        ))}
      </ScrollView>
    </>
  );
}

export function LibraryCard({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const bookmarks = useBookmarks();
  return (
    <Press onPress={() => nav.push({ name: 'library' })} label="My library" shine tilt>
      <Glass style={styles.widgetCard}>
        <Library size={28} color={t.ice} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink }}>My library</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
            {bookmarks.items.length} bookmark{bookmarks.items.length === 1 ? '' : 's'} · recent · downloads
          </Text>
        </View>
        <ChevronRight size={20} color={t.faint} />
      </Glass>
    </Press>
  );
}

/** Book source URL across server shapes (url | readUrl | pdfUrl | link). */
export const bookSourceUrl = (book: Book): string => {
  const b = book as Book & Record<string, unknown>;
  const v = b.readUrl ?? b.url ?? b.pdfUrl ?? b.link ?? b.sourceUrl;
  return typeof v === 'string' ? v : '';
};
export { colWidth };
export type { Paper };

const styles = StyleSheet.create({
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  rowCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginBottom: 12,
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  mockMeta: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10,
  },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  toolbar: {
    flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, flexWrap: 'wrap',
  },
  toolBtn: {
    width: 44, height: 44, borderRadius: 14, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  pagerWrap: {
    position: 'absolute', left: 16, right: 16, bottom: 18, alignItems: 'center',
  },
  pager: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10,
    borderRadius: 22, maxWidth: 560, width: '100%', justifyContent: 'center',
  },
  jumpInput: {
    width: 84, minHeight: 44, borderRadius: 12, borderWidth: 1,
    paddingHorizontal: 12, fontFamily: FONT_BODY, fontSize: 14,
  },
  pageSheet: {
    borderRadius: 10, borderWidth: 1, overflow: 'hidden', backgroundColor: '#FFFFFF',
    alignSelf: 'center',
  },
  pageChip: {
    minWidth: 44, minHeight: 40, borderRadius: 12, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
  },
  backBtn: { width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  flashFace: {
    flex: 1, padding: 26, alignItems: 'center', justifyContent: 'center', gap: 14,
  },
  statHero: { padding: 22, alignItems: 'center', gap: 8 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18,
    minHeight: 56, borderRadius: 20, marginBottom: 14,
  },
  widgetCard: {
    flexDirection: 'row', alignItems: 'center', gap: 16, padding: 18, marginBottom: 12,
  },
  recentCard: { width: 168, padding: 16, gap: 10, minHeight: 132 },
});
