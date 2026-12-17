import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image, Platform, ScrollView, StyleSheet, Switch, TextInput, View,
} from 'react-native';
import { Text } from './text';
import {
  Bell, CalendarClock, Check, ClipboardList, Flag, Flame, Heart, Megaphone, MessageCircle,
  Pin, Play, Radio, Search, Send, ShieldCheck, Sparkles, ThumbsUp, Trash2, Trophy, Users, Video,
} from 'lucide-react-native';
import {
  api, isAdmin, isStaff, type Announcement, type Assignment, type CommunityComment,
  type CommunityPost, type LiveChatMessage, type LiveSession, type Role,
} from './api';
import { useStore } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI,
  Glass, Press, PrimaryButton, Rise, Screen, SectionTitle, Skeleton,
  useFetch, useLayout, useSubjects,
} from './components';
import { colWidth } from './motion';
import { Embed } from './embed';
import type { Nav } from './nav';

/* ---------------- shared bits ---------------- */
export function RoleBadge({ role }: { role?: Role }) {
  const { t } = useStore();
  if (role !== 'teacher' && role !== 'admin') return null;
  const color = role === 'admin' ? t.coral : t.mint;
  return (
    <View style={[styles.badge, { borderColor: color, backgroundColor: t.chip }]}>
      <ShieldCheck size={12} color={color} />
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 11, color }}>
        {role === 'admin' ? 'Admin' : 'Teacher'}
      </Text>
    </View>
  );
}

export const fmtWhen = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });
};
export const fmtDay = (iso?: string): string => {
  if (!iso) return 'No due date';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const that = new Date(d); that.setHours(0, 0, 0, 0);
  const diff = Math.round((that.getTime() - today.getTime()) / 86400000);
  const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  if (diff < 0) return `Overdue · ${label}`;
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  return `Due ${label}`;
};

function ClassChips({ value, onChange, allLabel }: {
  value: number | undefined; onChange: (c: number | undefined) => void; allLabel?: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
      {allLabel ? (
        <Chip label={allLabel} active={value === undefined} onPress={() => onChange(undefined)} />
      ) : null}
      {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
        <Chip key={c} label={`Class ${c}`} active={value === c} onPress={() => onChange(c)} />
      ))}
    </ScrollView>
  );
}

function Notice({ text, tone }: { text: string; tone?: 'error' | 'ok' }) {
  const { t } = useStore();
  if (!text) return null;
  return (
    <Text style={{
      fontFamily: FONT_BODY, fontSize: 14, lineHeight: 20, marginVertical: 10,
      color: tone === 'error' ? t.danger : t.mint,
    }}>
      {text}
    </Text>
  );
}

/* ---------------- Videos (YouTube channel) ---------------- */
export function VideosScreen({ nav }: { nav: Nav }) {
  const { t, user } = useStore();
  const layout = useLayout();
  const [query, setQuery] = useState('');
  const [playing, setPlaying] = useState<{ videoId: string; title: string } | null>(null);
  const data = useFetch(async () => {
    const [videos, live] = await Promise.all([
      api.youtubeVideos(),
      api.youtubeLive().catch(() => ({ isLive: false } as { isLive: boolean; videoId?: string; title?: string })),
    ]);
    return { videos, live };
  }, []);

  const all = data.data?.videos.videos ?? [];
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? all.filter((v) => v.title.toLowerCase().includes(q)) : all;
  }, [all, query]);
  const channelTitle = data.data?.videos.channel?.title
    ?? data.data?.videos.channel?.channelTitle;
  const live = data.data?.live;
  const embedDomain = Platform.OS === 'web' && typeof window !== 'undefined'
    ? window.location.hostname : '';

  return (
    <Screen title="Videos"
      subtitle={channelTitle ? `From ${channelTitle} on YouTube` : 'Lessons from Abhishek Sir on YouTube'}
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {data.loading && <><Skeleton height={200} /><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}

      {!data.loading && !data.error && live?.isLive && live.videoId && (
        <Rise index={0}>
          <Glass strong style={[styles.liveCard, { borderColor: t.coral }]}>
            <View style={styles.rowCenter}>
              <View style={[styles.livePill, { backgroundColor: t.coral }]}>
                <Radio size={14} color="#2A0B06" />
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: '#2A0B06' }}>LIVE NOW</Text>
              </View>
              <Text numberOfLines={1}
                style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink, flex: 1 }}>
                {live.title || 'Live class'}
              </Text>
            </View>
            <Embed
              uri={`https://www.youtube-nocookie.com/embed/${live.videoId}?autoplay=1&rel=0`}
              title={live.title || 'Live class'} height={layout.desktop ? 420 : 240} />
            {Platform.OS === 'web' && embedDomain ? (
              <Embed
                uri={`https://www.youtube.com/live_chat?v=${live.videoId}&embed_domain=${embedDomain}`}
                title="Live chat" height={320} />
            ) : (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
                Live chat opens in the web version; here you can watch the stream in-app.
              </Text>
            )}
          </Glass>
        </Rise>
      )}

      {!data.loading && !data.error && !data.data?.videos.configured && (
        <Glass strong style={{ padding: 24, gap: 10, alignItems: 'flex-start' }}>
          <Video size={32} color={t.muted} />
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 20, color: t.ink }}>
            Teacher has not added channel yet
          </Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
            Once Abhishek Sir connects the YouTube channel, every lesson video will
            appear here and play inside the app.
          </Text>
          {isStaff(user) && (
            <PrimaryButton label="Add the channel in Admin"
              onPress={() => nav.push({ name: 'admin' })} />
          )}
        </Glass>
      )}

      {!data.loading && !data.error && data.data?.videos.configured && (
        <>
          {playing && (
            <Rise index={0}>
              <Glass strong style={{ padding: 16, gap: 12, marginBottom: 16 }}>
                <Embed
                  uri={`https://www.youtube-nocookie.com/embed/${playing.videoId}?autoplay=1&rel=0`}
                  title={playing.title} height={layout.desktop ? 460 : 240} />
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: t.ink }}>
                  {playing.title}
                </Text>
              </Glass>
            </Rise>
          )}
          <Field label="Search videos" value={query} onChangeText={setQuery}
            placeholder="e.g. fractions, photosynthesis…" returnKeyType="search" />
          {shown.length === 0 ? (
            <EmptyState title={query ? 'No videos match that search' : 'No videos yet'}
              body={query ? 'Try a shorter search.' : 'The channel is connected, but no videos were returned yet. Pull to refresh.'} />
          ) : (
            <View style={styles.tileGrid}>
              {shown.map((v, i) => (
                <Rise key={v.videoId} index={i % 10}
                  style={{ width: layout.mobile ? '100%' : colWidth(layout.desktop ? 3 : 2) }}>
                  <Press onPress={() => setPlaying(v)} label={`Play ${v.title}`} shine tilt>
                    <Glass style={styles.videoCard}>
                      <View>
                        {v.thumbnail ? (
                          <Image source={{ uri: v.thumbnail }} accessibilityLabel={v.title}
                            style={styles.thumb} resizeMode="cover" />
                        ) : (
                          <View style={[styles.thumb, styles.thumbEmpty, { backgroundColor: t.chip }]}>
                            <Video size={34} color={t.muted} />
                          </View>
                        )}
                        <View style={[styles.playBadge, { backgroundColor: t.coral }]}>
                          <Play size={16} color="#2A0B06" />
                        </View>
                      </View>
                      <Text numberOfLines={2}
                        style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink, lineHeight: 21 }}>
                        {v.title}
                      </Text>
                      {v.published ? (
                        <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                          {fmtWhen(v.published)}
                        </Text>
                      ) : null}
                    </Glass>
                  </Press>
                </Rise>
              ))}
            </View>
          )}
        </>
      )}
    </Screen>
  );
}

/* ---------------- Live classes ---------------- */
function SessionCard({ session, action }: { session: LiveSession; action?: React.ReactNode }) {
  const { t } = useStore();
  const isLive = session.status === 'live';
  return (
    <Glass strong={isLive} style={[styles.sessionCard, isLive ? { borderColor: t.coral } : null]}>
      <View style={styles.rowCenter}>
        {isLive ? (
          <View style={[styles.livePill, { backgroundColor: t.coral }]}>
            <Radio size={14} color="#2A0B06" />
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: '#2A0B06' }}>LIVE</Text>
          </View>
        ) : (
          <CalendarClock size={20} color={t.ice} />
        )}
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: t.ink, flex: 1 }}>
          {session.title}
        </Text>
      </View>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
        {[
          session.classLevel ? `Class ${session.classLevel}` : null,
          session.subject,
          session.hostName ? `with ${session.hostName}` : null,
          session.scheduledAt ? fmtWhen(session.scheduledAt) : null,
          (session.attendees ?? session.attendance)
            ? `${session.attendees ?? session.attendance} in class` : null,
        ].filter(Boolean).join(' · ')}
      </Text>
      {action}
    </Glass>
  );
}

export function LiveScreen({ nav }: { nav: Nav }) {
  const { t, user, profile } = useStore();
  const data = useFetch(() => api.live(), []);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const subjects = useSubjects(profile.classLevel);

  const goLive = async () => {
    if (!title.trim()) { setNotice('Give the class a title first.'); return; }
    setBusy(true); setNotice('');
    try {
      const { session } = await api.adminLiveCreate({
        title: title.trim(), classLevel: profile.classLevel,
        subject: subject || subjects[0] || 'Mathematics', scheduledAt: new Date().toISOString(),
      });
      const started = await api.adminLiveStart(session.id).catch(() => ({ session }));
      setTitle('');
      nav.push({ name: 'liveRoom', session: started.session ?? session });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not start the live class.');
    } finally { setBusy(false); }
  };

  return (
    <Screen title="Live classes" subtitle="Join Abhishek Sir live, or see what is coming up."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {isStaff(user) && (
        <Glass strong style={{ padding: 20, gap: 4, marginBottom: 8 }}>
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 18, color: t.ink }}>Go live now</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginBottom: 10 }}>
            Creates a class for Class {profile.classLevel} and starts it immediately.
          </Text>
          <Field label="Class title" value={title} onChangeText={setTitle}
            placeholder="e.g. Fractions revision" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
            <Chip label="Any subject" active={!subject} onPress={() => setSubject('')} />
            {subjects.map((s) => (
              <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
            ))}
          </ScrollView>
          <PrimaryButton coral label="Start live class" loading={busy} onPress={goLive} />
          <Notice text={notice} tone="error" />
        </Glass>
      )}
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && (
        <>
          <SectionTitle>Live now</SectionTitle>
          {(data.data?.live.length ?? 0) === 0 ? (
            <EmptyState title="No class is live right now"
              body="When a class starts it will appear here with a Join button. Check upcoming classes below." />
          ) : data.data?.live.map((s) => (
            <SessionCard key={s.id} session={s} action={(
              <PrimaryButton coral label="Join live class"
                onPress={() => nav.push({ name: 'liveRoom', session: s })} />
            )} />
          ))}
          <SectionTitle>Upcoming</SectionTitle>
          {(data.data?.upcoming.length ?? 0) === 0 ? (
            <Text style={[styles.mutedLine, { color: t.muted }]}>No upcoming classes scheduled yet.</Text>
          ) : data.data?.upcoming.map((s) => <SessionCard key={s.id} session={s} />)}
          <SectionTitle>Past classes</SectionTitle>
          {(data.data?.past.length ?? 0) === 0 ? (
            <Text style={[styles.mutedLine, { color: t.muted }]}>No past classes yet.</Text>
          ) : data.data?.past.map((s) => <SessionCard key={s.id} session={s} />)}
        </>
      )}
    </Screen>
  );
}

export function LiveRoomScreen({ nav, session }: { nav: Nav; session: LiveSession }) {
  const { t, user, profile } = useStore();
  const layout = useLayout();
  const staff = isStaff(user); // teacher/admin broadcast; students watch-only
  const [viewers, setViewers] = useState<number>(
    session.attendeeCount ?? session.attendees ?? session.attendance ?? 0);
  const [reactions, setReactions] = useState<Record<string, number>>(
    session.reactions ?? { heart: 0, like: 0, fire: 0, clap: 0 });
  const [messages, setMessages] = useState<LiveChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [sending, setSending] = useState(false);
  const leftRef = useRef(false);
  const name = user?.name || profile.name || 'Student';

  // YouTube-live style embed, fully in-app (never opens a new page):
  // teacher = normal broadcast controls; student = watch-only, mic/cam
  // muted, no meeting toolbar, no filmstrip/tile, no self view.
  const roomUrl = useMemo(() => {
    const base = `https://meet.jit.si/${encodeURIComponent(session.roomName || '')}`;
    if (!session.roomName) return '';
    const cfg: Record<string, string> = {
      'config.prejoinPageEnabled': 'false',
      'config.disableDeepLinking': 'true',
      'config.disableTileView': 'true',
      'config.filmstrip.disableStageFilmstrip': 'true',
      'config.hideConferenceSubject': 'true',
      'config.disableInviteFunctions': 'true',
      'config.enableClosePage': 'false',
      'config.doNotStoreRoom': 'true',
      'config.requireDisplayName': 'false',
      'interfaceConfig.SHOW_JITSI_WATERMARK': 'false',
      'interfaceConfig.MOBILE_APP_PROMO': 'false',
      'interfaceConfig.DISABLE_JOIN_LEAVE_NOTIFICATIONS': 'true',
      'userInfo.displayName': JSON.stringify(name),
    };
    if (staff) {
      cfg['config.startWithAudioMuted'] = 'false';
      cfg['config.startWithVideoMuted'] = 'false';
      cfg['config.toolbarButtons'] = JSON.stringify(
        ['microphone', 'camera', 'desktop', 'fullscreen']);
    } else {
      cfg['config.startWithAudioMuted'] = 'true';
      cfg['config.startWithVideoMuted'] = 'true';
      cfg['config.disableSelfView'] = 'true';
      cfg['config.toolbarButtons'] = JSON.stringify(['fullscreen']);
      cfg['interfaceConfig.TOOLBAR_BUTTONS'] = JSON.stringify(['fullscreen']);
      cfg['interfaceConfig.FILM_STRIP_MAX_HEIGHT'] = '0';
    }
    const hash = Object.entries(cfg)
      .map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
    return `${base}#${hash}`;
  }, [session.roomName, name, staff]);

  useEffect(() => {
    let live = true;
    api.liveJoin(session.id).catch(() => { /* attendance best-effort */ });
    const pollChat = () => {
      api.liveChat(session.id).then((m) => { if (live) setMessages(m); }).catch(() => {});
    };
    const pollMeta = () => {
      api.live().then((r) => {
        if (!live) return;
        const s = [...r.live, ...r.upcoming].find((x) => x.id === session.id);
        if (s) {
          if (typeof s.attendeeCount === 'number') setViewers(s.attendeeCount);
          if (s.reactions) setReactions(s.reactions);
        }
      }).catch(() => {});
    };
    pollChat(); pollMeta();
    const a = setInterval(pollChat, 3000);
    const b = setInterval(pollMeta, 5000);
    return () => {
      live = false;
      clearInterval(a); clearInterval(b);
      if (!leftRef.current) api.liveLeave(session.id).catch(() => {});
    };
  }, [session.id]);

  const leave = async () => {
    leftRef.current = true;
    try { await api.liveLeave(session.id); } catch { /* leaving locally regardless */ }
    nav.pop();
  };
  const send = async () => {
    const text = draft.trim();
    if (!text) return;
    setSending(true); setNotice('');
    try {
      const r = await api.liveChatPost(session.id, text);
      setDraft('');
      if (r.message) {
        const m: any = r.message;
        setMessages((prev) => [...prev, {
          id: m.id, text: m.text,
          userName: m.userName || m.name || name, at: m.at || m.createdAt,
        }]);
      } else setMessages(await api.liveChat(session.id).catch(() => messages));
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Message did not send. Try again.');
    } finally { setSending(false); }
  };
  const react = (kind: 'heart' | 'like' | 'fire' | 'clap') => {
    setReactions((r) => ({ ...r, [kind]: (r[kind] || 0) + 1 }));
    api.liveReact(session.id, kind)
      .then((r) => setReactions(r.reactions)).catch(() => {});
  };

  const reactionBtn = (kind: 'heart' | 'like' | 'fire' | 'clap',
    Icon: any, label: string, color: string) => (
    <Press onPress={() => react(kind)} label={label}>
      <View style={[styles.reactionBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
        <Icon size={17} color={color} />
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.ink }}>
          {reactions[kind] || 0}
        </Text>
      </View>
    </Press>
  );

  const chat = (
    <Glass strong style={{ padding: 16, gap: 10, flex: layout.desktop ? 1 : undefined }}>
      <View style={styles.rowCenter}>
        <MessageCircle size={19} color={t.mint} />
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink, flex: 1 }}>
          Live chat
        </Text>
        <View style={styles.rowCenter}>
          <Users size={15} color={t.muted} />
          <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
            {viewers} watching
          </Text>
        </View>
      </View>
      <ScrollView style={{ maxHeight: layout.desktop ? 420 : 280 }} nestedScrollEnabled
        showsVerticalScrollIndicator={false}>
        {messages.length === 0 ? (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            No messages yet. Say hello to the class.
          </Text>
        ) : messages.map((m) => (
          <View key={m.id} style={{ marginBottom: 10 }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.mint }}>
              {m.userName}
              {m.at ? <Text style={{ fontFamily: FONT_BODY, color: t.faint }}> · {fmtWhen(m.at)}</Text> : null}
            </Text>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 20 }}>
              {m.text}
            </Text>
          </View>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label="Chat" value={draft} onChangeText={setDraft}
            placeholder="Chat with the class…" returnKeyType="send"
            onSubmitEditing={send} />
        </View>
        <Press onPress={send} label="Send message" disabled={sending}>
          <View style={[styles.sendBtn, { backgroundColor: t.mint }]}>
            <Send size={19} color={t.onAccent} />
          </View>
        </Press>
      </View>
      <Notice text={notice} tone="error" />
    </Glass>
  );

  const broadcast = (
    <View style={{ flex: layout.desktop ? 2 : undefined, gap: 12 }}>
      <View style={{ borderRadius: 20, overflow: 'hidden', backgroundColor: '#000' }}>
        {roomUrl ? (
          <Embed uri={roomUrl} title={session.title}
            height={layout.desktop ? 540 : 260} />
        ) : (
          <View style={{ height: 260, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: '#fff', textAlign: 'center' }}>
              Stream is starting… ask your teacher to start the class again if this stays.
            </Text>
          </View>
        )}
      </View>
      <View style={[styles.rowCenter, { flexWrap: 'wrap', gap: 10 }]}>
        <View style={[styles.liveBadge, { backgroundColor: t.coral }]}>
          <Radio size={13} color="#2A0B06" />
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: '#2A0B06' }}>LIVE</Text>
        </View>
        <View style={styles.rowCenter}>
          <Users size={15} color={t.muted} />
          <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>
            {viewers} watching now
          </Text>
        </View>
        <View style={{ flex: 1 }} />
        {reactionBtn('heart', Heart, 'Love reaction', t.coral)}
        {reactionBtn('like', ThumbsUp, 'Like reaction', t.mint)}
        {reactionBtn('fire', Flame, 'Fire reaction', t.coral)}
        {reactionBtn('clap', Sparkles, 'Clap reaction', t.ice)}
      </View>
      <View>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink, lineHeight: 28 }}>
          {session.title}
        </Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, marginTop: 4 }}>
          {[
            session.classLevel ? `Class ${session.classLevel}` : null,
            session.subject,
            session.hostName ? `with ${session.hostName}` : null,
            staff ? 'You are broadcasting. If the room asks, sign in inside the video to start the class (Jitsi moderator check).' : 'Watch-only, your mic and camera are off. If you see Waiting for a moderator, stay here, the teacher is starting.',
          ].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </View>
  );

  return (
    <Screen title="Live class" subtitle={session.subject || 'Live now'}
      onBack={leave}
      right={(
        <Press onPress={leave} label="Leave class">
          <View style={[styles.leaveBtn, { backgroundColor: t.coral }]}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: '#2A0B06' }}>Leave</Text>
          </View>
        </Press>
      )}>
      {layout.desktop ? (
        <View style={{ flexDirection: 'row', gap: 18, alignItems: 'flex-start' }}>
          {broadcast}
          {chat}
        </View>
      ) : (
        <View style={{ gap: 16 }}>
          {broadcast}
          {chat}
        </View>
      )}
    </Screen>
  );
}

/* ---------------- Community ---------------- */
function PostCard({ post, onChange }: {
  post: CommunityPost; onChange: (p: CommunityPost | null) => void;
}) {
  const { t, user } = useStore();
  const [expanded, setExpanded] = useState(false);
  const [comments, setComments] = useState<CommunityComment[] | null>(null);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [reported, setReported] = useState(false);
  const staff = isStaff(user);

  const like = async () => {
    const optimistic = {
      ...post, myLike: !post.myLike,
      likeCount: Math.max(0, post.likeCount + (post.myLike ? -1 : 1)),
    };
    onChange(optimistic);
    try {
      const r = await api.communityLike(post.id);
      onChange({
        ...optimistic,
        likeCount: r.likeCount ?? optimistic.likeCount,
        myLike: r.myLike ?? optimistic.myLike,
      });
    } catch {
      onChange(post);
      setNotice('Like did not save. Try again.');
    }
  };
  const toggleComments = async () => {
    const next = !expanded;
    setExpanded(next);
    if (next && comments === null) {
      try { setComments(await api.communityComments(post.id)); }
      catch (e) {
        setComments([]);
        setNotice(e instanceof Error ? e.message : 'Comments could not load.');
      }
    }
  };
  const comment = async () => {
    const text = draft.trim();
    if (!text) return;
    try {
      const r = await api.communityComment(post.id, text);
      setComments((c) => [...(c ?? []), r.comment]);
      setDraft('');
      onChange({ ...post, commentCount: post.commentCount + 1 });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Comment did not send.');
    }
  };
  const report = async () => {
    try {
      await api.communityReport(post.id);
      setReported(true);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Report did not send.');
    }
  };
  const pin = async () => {
    try {
      await api.adminCommunityPin(post.id, !post.pinned);
      onChange({ ...post, pinned: !post.pinned });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Pin did not save.');
    }
  };
  const remove = async () => {
    try {
      await api.adminCommunityDelete(post.id);
      onChange(null);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Delete did not work.');
    }
  };

  const actionBtn = (
    label: string, icon: React.ReactNode, onPress: () => void, active?: boolean,
  ) => (
    <Press onPress={onPress} label={label}>
      <View style={[styles.postAction, {
        backgroundColor: active ? t.chip : 'transparent', borderColor: t.border,
      }]}>
        {icon}
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: active ? t.coral : t.muted }}>
          {label}
        </Text>
      </View>
    </Press>
  );

  return (
    <Glass strong={!!post.pinned}
      style={[styles.postCard, post.pinned ? { borderColor: t.coral } : null]}>
      <View style={styles.rowCenter}>
        <View style={[styles.avatar, { backgroundColor: t.mint }]}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.onAccent }}>
            {(post.authorName || 'S').trim().slice(0, 1).toUpperCase()}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <View style={[styles.rowCenter, { gap: 8 }]}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
              {post.authorName}
            </Text>
            <RoleBadge role={post.authorRole} />
            {post.pinned && (
              <View style={styles.rowCenter}>
                <Pin size={13} color={t.coral} />
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 11, color: t.coral }}>Pinned</Text>
              </View>
            )}
          </View>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
            {[
              post.classLevel ? `Class ${post.classLevel}` : null,
              post.subject, post.createdAt ? fmtWhen(post.createdAt) : null,
            ].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </View>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 15, color: t.ink, lineHeight: 22 }}>
        {post.text}
      </Text>
      <View style={[styles.rowCenter, { flexWrap: 'wrap' }]}>
        {actionBtn(`${post.likeCount}`,
          <Heart size={17} color={post.myLike ? t.coral : t.muted}
            fill={post.myLike ? t.coral : 'transparent'} />, like, post.myLike)}
        {actionBtn(`${post.commentCount} comments`,
          <MessageCircle size={17} color={t.muted} />, toggleComments)}
        {reported
          ? <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.mint }}>Reported. Thank you.</Text>
          : actionBtn('Report', <Flag size={16} color={t.muted} />, report)}
        {staff && actionBtn(post.pinned ? 'Unpin' : 'Pin',
          <Pin size={16} color={t.mint} />, pin)}
        {staff && actionBtn('Delete', <Trash2 size={16} color={t.danger} />, remove)}
      </View>
      <Notice text={notice} tone="error" />
      {expanded && (
        <View style={{ gap: 10 }}>
          {comments === null && <Skeleton height={56} />}
          {comments?.length === 0 && (
            <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
              No comments yet. Be the first to help.
            </Text>
          )}
          {comments?.map((c) => (
            <View key={c.id} style={[styles.commentBox, { backgroundColor: t.chip, borderColor: t.border }]}>
              <View style={[styles.rowCenter, { gap: 8 }]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.ink }}>{c.authorName}</Text>
                <RoleBadge role={c.authorRole} />
              </View>
              <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 20 }}>
                {c.text}
              </Text>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Your comment" value={draft} onChangeText={setDraft}
                placeholder="Help a squad member…" returnKeyType="send" onSubmitEditing={comment} />
            </View>
            <Press onPress={comment} label="Send comment">
              <View style={[styles.sendBtn, { backgroundColor: t.mint }]}>
                <Send size={19} color={t.onAccent} />
              </View>
            </Press>
          </View>
        </View>
      )}
    </Glass>
  );
}

export function CommunityScreen({ nav }: { nav: Nav }) {
  const { t, profile, lastSubject } = useStore();
  const [cls, setCls] = useState<number | undefined>(undefined);
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const [posting, setPosting] = useState(false);
  const subjects = useSubjects(profile.classLevel);

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 400);
    return () => clearTimeout(id);
  }, [query]);

  const data = useFetch(
    () => api.communityPosts({ class: cls, subject, q: debounced || undefined }),
    [cls, subject, debounced]);
  useEffect(() => { if (data.data) setPosts(data.data); }, [data.data]);

  const post = async () => {
    const text = draft.trim();
    if (!text) { setNotice('Write something first.'); return; }
    setPosting(true); setNotice('');
    try {
      const r = await api.communityCreate({
        text, classLevel: cls ?? profile.classLevel, subject: subject ?? lastSubject,
      });
      setPosts((p) => [r.post, ...p]);
      setDraft('');
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Post did not send. Try again.');
    } finally { setPosting(false); }
  };

  return (
    <Screen title="Community" subtitle="Ask doubts, share wins, help the squad."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <Glass strong style={{ padding: 18, gap: 6, marginBottom: 16 }}>
        <TextInput value={draft} onChangeText={setDraft} multiline
          placeholder={`Share with Class ${cls ?? profile.classLevel}…`}
          placeholderTextColor={t.faint} accessibilityLabel="Write a post"
          style={[styles.composer, {
            backgroundColor: t.input, borderColor: t.border, color: t.ink,
          }]} />
        <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
          Posts as Class {cls ?? profile.classLevel} · {subject ?? lastSubject}. Be kind — teachers moderate this feed.
        </Text>
        <PrimaryButton label="Post to community" loading={posting} onPress={post} />
        <Notice text={notice} tone="error" />
      </Glass>

      <Field label="Search posts" value={query} onChangeText={setQuery}
        placeholder="Search doubts and topics…" returnKeyType="search" />
      <ClassChips value={cls} onChange={setCls} allLabel="All classes" />
      <View style={{ height: 10 }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
        <Chip label="All subjects" active={!subject} onPress={() => setSubject(undefined)} />
        {subjects.map((s) => (
          <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
        ))}
      </ScrollView>
      <View style={{ height: 16 }} />

      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && posts.length === 0 && (
        <EmptyState title="Nothing here yet"
          body="No posts match this filter. Start the conversation with the composer above." />
      )}
      <View style={{ gap: 14 }}>
        {posts.map((p, i) => (
          <Rise key={p.id} index={i % 8}>
            <PostCard post={p} onChange={(next) => setPosts((all) => (
              next === null
                ? all.filter((x) => x.id !== p.id)
                : all.map((x) => (x.id === p.id ? next : x))
            ))} />
          </Rise>
        ))}
      </View>
    </Screen>
  );
}

/* ---------------- Notifications ---------------- */
export function NotificationsScreen({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const data = useFetch(() => api.notifications(), []);
  const [marked, setMarked] = useState(false);
  useEffect(() => {
    if (data.data && data.data.unread > 0 && !marked) {
      setMarked(true);
      api.notificationsRead().catch(() => {});
    }
  }, [data.data, marked]);
  return (
    <Screen title="Notifications" subtitle="Announcements, live classes and assignments."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && (data.data?.notifications.length ?? 0) === 0 && (
        <EmptyState title="All quiet"
          body="New announcements, live classes and assignments will land here." />
      )}
      <View style={{ gap: 12 }}>
        {data.data?.notifications.map((n, i) => (
          <Rise key={n.id} index={i % 8}>
            <Glass strong={!n.read} style={styles.notifCard}>
              <View style={[styles.iconBadge, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Bell size={20} color={n.read ? t.muted : t.coral} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>{n.title}</Text>
                {n.body ? (
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
                    {n.body}
                  </Text>
                ) : null}
                {n.createdAt ? (
                  <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint, marginTop: 3 }}>
                    {fmtWhen(n.createdAt)}
                  </Text>
                ) : null}
              </View>
              {!n.read && <View style={[styles.unreadDot, { backgroundColor: t.coral }]} />}
            </Glass>
          </Rise>
        ))}
      </View>
    </Screen>
  );
}

/** Bell with live unread count (polls gently, fails silent to 0). */
export function NotificationBell({ onPress, compact }: { onPress: () => void; compact?: boolean }) {
  const { t } = useStore();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let live = true;
    const load = () => {
      api.notifications()
        .then((r) => { if (live) setUnread(r.unread); })
        .catch(() => { if (live) setUnread(0); });
    };
    load();
    const id = setInterval(load, 60000);
    return () => { live = false; clearInterval(id); };
  }, []);
  return (
    <Press onPress={onPress} label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
      <View style={[compact ? styles.bellCompact : styles.bell,
        { backgroundColor: t.chip, borderColor: t.border }]}>
        <Bell size={20} color={unread ? t.coral : t.muted} />
        {unread > 0 && (
          <View style={[styles.bellCount, { backgroundColor: t.coral }]}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 11, color: '#2A0B06' }}>
              {unread > 99 ? '99+' : unread}
            </Text>
          </View>
        )}
      </View>
    </Press>
  );
}

/* ---------------- Leaderboard ---------------- */
export function LeaderboardScreen({ nav }: { nav: Nav }) {
  const { t, user, settings } = useStore();
  const data = useFetch(() => api.leaderboard(), []);
  const rankColor = (i: number) => (i === 0 ? t.mint : i === 1 ? t.coral : i === 2 ? t.ice : t.muted);
  return (
    <Screen title="Leaderboard" subtitle="XP earned across the squad. Only students who opt in appear."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      {!settings.leaderboardOptIn && (
        <Glass style={{ padding: 16, marginBottom: 14, gap: 8 }}>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
            You are not on the leaderboard yet. Turn on leaderboard opt-in in Settings
            to show your name and XP.
          </Text>
          <PrimaryButton label="Open Settings" onPress={() => nav.push({ name: 'settings' })} />
        </Glass>
      )}
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && (data.data?.length ?? 0) === 0 && (
        <EmptyState title="No one on the board yet"
          body="Opt in from Settings and earn XP from practice, games and assignments to appear here." />
      )}
      <View style={{ gap: 10 }}>
        {data.data?.map((e, i) => {
          const mine = !!user && (e.userId === user.id || e.id === user.id || e.name === user.name);
          return (
            <Rise key={`${e.userId ?? e.id ?? e.name}-${i}`} index={i % 10}>
              <Glass strong={mine || i < 3}
                style={[styles.leaderRow, mine ? { borderColor: t.mint } : null]}>
                <View style={[styles.rankBadge, { borderColor: rankColor(i), backgroundColor: t.chip }]}>
                  {i < 3
                    ? <Trophy size={17} color={rankColor(i)} />
                    : <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.muted }}>{e.rank ?? i + 1}</Text>}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
                    {e.name}{mine ? ' (you)' : ''}
                  </Text>
                  {e.classLevel ? (
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                      Class {e.classLevel}
                    </Text>
                  ) : null}
                </View>
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 17, color: rankColor(i) }}>
                  {e.xp.toLocaleString('en-IN')} XP
                </Text>
              </Glass>
            </Rise>
          );
        })}
      </View>
    </Screen>
  );
}

/* ---------------- Assignments (student) ---------------- */
export function AssignmentRow({ a, onToggle }: {
  a: Assignment; onToggle?: (a: Assignment) => void;
}) {
  const { t } = useStore();
  const overdue = !!a.dueDate && !a.myDone && new Date(a.dueDate).getTime() < Date.now() - 86400000;
  return (
    <Glass strong={!!a.myDone} style={styles.assignRow}>
      {onToggle ? (
        <Press onPress={() => onToggle(a)} label={a.myDone ? `Mark ${a.title} not done` : `Mark ${a.title} done`}>
          <View style={[styles.checkbox, {
            backgroundColor: a.myDone ? t.mint : 'transparent',
            borderColor: a.myDone ? t.mint : t.border,
          }]}>
            {a.myDone && <Check size={18} color={t.onAccent} />}
          </View>
        </Press>
      ) : (
        <ClipboardList size={22} color={t.ice} />
      )}
      <View style={{ flex: 1 }}>
        <Text style={{
          fontFamily: FONT_SEMI, fontSize: 15, color: t.ink,
          textDecorationLine: a.myDone ? 'line-through' : 'none',
        }}>
          {a.title}
        </Text>
        {a.description ? (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            {a.description}
          </Text>
        ) : null}
        <Text style={{
          fontFamily: FONT_MED, fontSize: 12, marginTop: 3,
          color: a.myDone ? t.mint : overdue ? t.coral : t.muted,
        }}>
          {[`Class ${a.classLevel}`, a.subject, a.myDone ? 'Done' : fmtDay(a.dueDate)]
            .filter(Boolean).join(' · ')}
        </Text>
      </View>
    </Glass>
  );
}

export function AssignmentsScreen({ nav }: { nav: Nav }) {
  const { profile } = useStore();
  const [cls, setCls] = useState<number | undefined>(profile.classLevel);
  const [items, setItems] = useState<Assignment[]>([]);
  const [notice, setNotice] = useState('');
  const data = useFetch(() => api.assignments(cls), [cls]);
  useEffect(() => { if (data.data) setItems(data.data); }, [data.data]);

  const toggle = async (a: Assignment) => {
    const next = { ...a, myDone: !a.myDone };
    setItems((all) => all.map((x) => (x.id === a.id ? next : x)));
    try {
      await api.assignmentDone(a.id, next.myDone);
    } catch (e) {
      setItems((all) => all.map((x) => (x.id === a.id ? a : x)));
      setNotice(e instanceof Error ? e.message : 'Could not save. Try again.');
    }
  };
  const open = items.filter((a) => !a.myDone);
  const done = items.filter((a) => a.myDone);
  return (
    <Screen title="Assignments" subtitle="Tick work off as you finish it."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <ClassChips value={cls} onChange={setCls} allLabel="All classes" />
      <View style={{ height: 16 }} />
      <Notice text={notice} tone="error" />
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && items.length === 0 && (
        <EmptyState title="No assignments here"
          body="Your teacher has not set assignments for this class yet. Enjoy the clear desk." />
      )}
      {open.length > 0 && <SectionTitle>To do</SectionTitle>}
      <View style={{ gap: 10 }}>
        {open.map((a) => <AssignmentRow key={a.id} a={a} onToggle={toggle} />)}
      </View>
      {done.length > 0 && <SectionTitle>Done</SectionTitle>}
      <View style={{ gap: 10 }}>
        {done.map((a) => <AssignmentRow key={a.id} a={a} onToggle={toggle} />)}
      </View>
    </Screen>
  );
}

/* ---------------- Timetable (student view) ---------------- */
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export function TimetableScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const [cls, setCls] = useState<number | undefined>(profile.classLevel);
  const data = useFetch(() => api.timetable(cls), [cls]);
  const today = DAYS[(new Date().getDay() + 6) % 7];
  const grouped = useMemo(() => {
    const map = new Map<string, NonNullable<typeof data.data>>();
    (data.data ?? []).forEach((e) => {
      const day = DAYS.find((d) => d.toLowerCase() === (e.day || '').toLowerCase()) ?? e.day;
      map.set(day, [...(map.get(day) ?? []), e]);
    });
    return DAYS.filter((d) => map.has(d)).map((d) => [d, map.get(d) ?? []] as const)
      .concat([...map.entries()].filter(([d]) => !DAYS.includes(d)));
  }, [data.data]);
  return (
    <Screen title="Timetable" subtitle="Your class schedule, day by day."
      onBack={nav.pop} onRefresh={data.refresh} refreshing={data.refreshing}>
      <ClassChips value={cls} onChange={setCls} allLabel="All classes" />
      <View style={{ height: 8 }} />
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && (data.data?.length ?? 0) === 0 && (
        <EmptyState title="No timetable published yet"
          body="Your teacher has not published a timetable for this class yet." />
      )}
      {grouped.map(([day, entries]) => (
        <View key={day}>
          <SectionTitle>{day === today ? `${day} · today` : day}</SectionTitle>
          <Glass strong={day === today} style={{ padding: 8 }}>
            {entries.map((e, i) => (
              <View key={`${day}-${i}`} style={[styles.ttRow,
                i < entries.length - 1 ? { borderBottomColor: t.border, borderBottomWidth: 1 } : null]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.ice, width: 92 }}>
                  {e.time}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>{e.subject}</Text>
                  {e.teacher ? (
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>{e.teacher}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </Glass>
        </View>
      ))}
    </Screen>
  );
}

/* ---------------- Home extras: announcements / live / due / notifications ---------------- */
export function HomeExtras({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const data = useFetch(async () => {
    const [announcements, live, ytLive, assignments, notifications] = await Promise.all([
      api.announcements().catch(() => [] as Announcement[]),
      api.live().catch(() => ({ live: [], upcoming: [], past: [] })),
      api.youtubeLive().catch(() => ({ isLive: false } as { isLive: boolean; title?: string })),
      api.assignments(profile.classLevel).catch(() => [] as Assignment[]),
      api.notifications().catch(() => ({ notifications: [], unread: 0 })),
    ]);
    return { announcements, live, ytLive, assignments, notifications };
  }, [profile.classLevel]);

  if (data.loading || !data.data) return null;
  const { announcements, live, ytLive, assignments, notifications } = data.data;
  const dueSoon = assignments.filter((a) => !a.myDone)
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999')).slice(0, 3);
  const sortedAnn = [...announcements].sort(
    (a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false)).slice(0, 6);
  const nothing = !sortedAnn.length && !live.live.length && !ytLive.isLive
    && !dueSoon.length && !notifications.notifications.length;
  if (nothing) return null;

  return (
    <View>
      {(live.live.length > 0 || ytLive.isLive) && (
        <Rise index={1}>
          <Press onPress={() => nav.push({ name: live.live.length ? 'live' : 'videos' })}
            label="Join the live class" shine>
            <Glass strong style={[styles.homeLive, { borderColor: t.coral }]}>
              <View style={[styles.livePill, { backgroundColor: t.coral }]}>
                <Radio size={14} color="#2A0B06" />
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: '#2A0B06' }}>LIVE NOW</Text>
              </View>
              <Text numberOfLines={1}
                style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink, flex: 1 }}>
                {live.live[0]?.title || ytLive.title || 'A class is live'}
              </Text>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.coral }}>Join →</Text>
            </Glass>
          </Press>
        </Rise>
      )}

      {sortedAnn.length > 0 && (
        <>
          <SectionTitle>Announcements</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            snapToInterval={layout.desktop ? 356 : 296} decelerationRate="fast"
            contentContainerStyle={{ gap: 12, paddingVertical: 2 }}>
            {sortedAnn.map((a) => (
              <Glass key={a.id} strong={!!a.pinned}
                style={[styles.annCard, { width: layout.desktop ? 344 : 284 },
                  a.pinned ? { borderColor: t.coral } : null]}>
                <View style={styles.rowCenter}>
                  <Megaphone size={17} color={a.pinned ? t.coral : t.mint} />
                  {a.pinned && (
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 11, color: t.coral }}>PINNED</Text>
                  )}
                  {a.createdAt ? (
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 11, color: t.faint }}>
                      {fmtWhen(a.createdAt)}
                    </Text>
                  ) : null}
                </View>
                <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink }}>{a.title}</Text>
                <Text numberOfLines={4}
                  style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
                  {a.body}
                </Text>
              </Glass>
            ))}
          </ScrollView>
        </>
      )}

      {dueSoon.length > 0 && (
        <>
          <SectionTitle>Assignments due soon</SectionTitle>
          <View style={{ gap: 10 }}>
            {dueSoon.map((a) => (
              <Press key={a.id} onPress={() => nav.push({ name: 'assignments' })}
                label={`Open assignments: ${a.title}`} shine>
                <AssignmentRow a={a} />
              </Press>
            ))}
          </View>
        </>
      )}

      {notifications.notifications.length > 0 && (
        <>
          <SectionTitle>
            {notifications.unread > 0
              ? `Notifications · ${notifications.unread} new` : 'Notifications'}
          </SectionTitle>
          <Press onPress={() => nav.push({ name: 'notifications' })}
            label="Open notifications" shine>
            <Glass style={{ padding: 16, gap: 10 }}>
              {notifications.notifications.slice(0, 3).map((n) => (
                <View key={n.id} style={styles.rowCenter}>
                  {!n.read && <View style={[styles.unreadDot, { backgroundColor: t.coral }]} />}
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1}
                      style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink }}>{n.title}</Text>
                    {n.body ? (
                      <Text numberOfLines={1}
                        style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>{n.body}</Text>
                    ) : null}
                  </View>
                  <Bell size={16} color={t.muted} />
                </View>
              ))}
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.mint }}>
                See all notifications →
              </Text>
            </Glass>
          </Press>
        </>
      )}
    </View>
  );
}

/** Leaderboard opt-in toggle (Settings). Persists locally + to account. */
export function LeaderboardOptInRow() {
  const { t, settings, setSettings, user, setUser } = useStore();
  const [notice, setNotice] = useState('');
  const toggle = async (v: boolean) => {
    setSettings({ leaderboardOptIn: v });
    if (!user) return;
    try {
      const r = await api.updateMe({
        leaderboardOptIn: v,
        preferences: { ...(user.preferences ?? {}), leaderboardOptIn: v },
      });
      setUser(r.user);
      setNotice(v ? 'You are on the leaderboard.' : 'You are hidden from the leaderboard.');
    } catch {
      setNotice('Saved on this device; account sync will retry later.');
    }
  };
  return (
    <View>
      <View style={styles.toggleRow}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 15, color: t.ink }}>Leaderboard opt-in</Text>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 18 }}>
            Show my name and XP on the squad leaderboard.
          </Text>
        </View>
        <Switch value={settings.leaderboardOptIn} onValueChange={toggle}
          accessibilityLabel="Leaderboard opt-in"
          trackColor={{ true: t.mint, false: t.border }} thumbColor="#FFFFFF" />
      </View>
      <Notice text={notice} />
    </View>
  );
}

export { isAdmin, isStaff, Search as SearchIcon };

const styles = StyleSheet.create({
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1,
  },
  livePill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, minHeight: 28, borderRadius: 999, justifyContent: 'center',
  },
  liveCard: { padding: 16, gap: 14, marginBottom: 16 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  videoCard: { padding: 14, gap: 10, marginBottom: 12, height: '100%' },
  thumb: { width: '100%', aspectRatio: 16 / 9, borderRadius: 14 },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  playBadge: {
    position: 'absolute', right: 10, bottom: 10, width: 36, height: 36,
    borderRadius: 18, alignItems: 'center', justifyContent: 'center',
  },
  sessionCard: { padding: 18, gap: 10, marginBottom: 12 },
  mutedLine: { fontFamily: FONT_BODY, fontSize: 14, marginBottom: 6 },
  sendBtn: {
    width: 52, height: 52, borderRadius: 16, marginBottom: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  liveBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8,
  },
  reactionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1,
  },
  leaveBtn: {
    minHeight: 44, paddingHorizontal: 18, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  composer: {
    minHeight: 88, borderRadius: 16, borderWidth: 1, padding: 14,
    fontFamily: FONT_BODY, fontSize: 15, textAlignVertical: 'top',
  },
  postCard: { padding: 18, gap: 12 },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  postAction: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44,
    paddingHorizontal: 12, borderRadius: 999, borderWidth: 1,
  },
  commentBox: { padding: 12, borderRadius: 14, borderWidth: 1, gap: 4 },
  notifCard: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16,
  },
  iconBadge: {
    width: 44, height: 44, borderRadius: 15, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  unreadDot: { width: 9, height: 9, borderRadius: 5 },
  bell: {
    width: 46, height: 46, borderRadius: 15, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  bellCompact: {
    width: 44, height: 44, borderRadius: 14, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  bellCount: {
    position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20,
    borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center',
  },
  leaderRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16,
  },
  rankBadge: {
    width: 44, height: 44, borderRadius: 15, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  assignRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16,
  },
  checkbox: {
    width: 44, height: 44, borderRadius: 14, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  ttRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 14, paddingVertical: 13, minHeight: 52,
  },
  homeLive: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 16, marginBottom: 6,
  },
  annCard: { padding: 16, gap: 8, minHeight: 132 },
  toggleRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingVertical: 14, minHeight: 56,
  },
});
