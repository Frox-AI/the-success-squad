import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { Text } from './text';
import {
  BarChart3, CalendarClock, ChevronDown, ChevronUp, ClipboardList, Eye, EyeOff,
  Flag, Megaphone, Pin, Radio, ShieldCheck, Trash2, Users, Youtube,
} from 'lucide-react-native';
import {
  api, isAdmin, isStaff, type Announcement, type Assignment, type LiveSession,
  type Role, type SiteBannerColour, type SiteConfig, type SiteCustomSection,
  type SiteFeatureKey, type TimetableEntry, type User,
} from './api';
import { useSite } from './site';
import { APP_VERSION } from './version';
import { useStore } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI,
  Glass, Press, PrimaryButton, Rise, Screen, SectionTitle, Skeleton,
  useFetch, useLayout, useSubjects,
} from './components';
import { AnimatedCounter, colWidth } from './motion';
import { RoleBadge, fmtDay, fmtWhen } from './social';
import type { Nav } from './nav';

type Section = 'overview' | 'channel' | 'users' | 'announcements'
  | 'assignments' | 'timetable' | 'live' | 'moderation' | 'updates' | 'website' | 'ai';
const SECTIONS: [Section, string][] = [
  ['overview', 'Overview'], ['channel', 'YouTube channel'], ['users', 'Users'],
  ['announcements', 'Announcements'], ['assignments', 'Assignments'],
  ['timetable', 'Timetable'], ['live', 'Live manager'], ['moderation', 'Moderation'],
  ['updates', 'App updates'], ['website', 'Website controls'], ['ai', 'AI Tutor'],
];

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
const errText = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/* ---------------- Overview ---------------- */
function Overview() {
  const { t } = useStore();
  const layout = useLayout();
  const stats = useFetch(() => api.adminStats(), []);
  const labels: [string, string][] = [
    ['users', 'Total users'], ['students', 'Students'], ['teachers', 'Teachers'],
    ['admins', 'Admins'], ['posts', 'Community posts'], ['assignments', 'Assignments'],
    ['liveSessions', 'Live sessions'], ['announcements', 'Announcements'],
    ['questions', 'Questions'], ['papers', 'Sample papers'], ['books', 'Books'],
  ];
  const shown = labels.filter(([k]) => typeof stats.data?.[k] === 'number');
  return (
    <View>
      {stats.loading && <><Skeleton /><Skeleton /></>}
      {stats.error && <ErrorState message={stats.error} onRetry={stats.retry} />}
      {!stats.loading && !stats.error && shown.length === 0 && (
        <EmptyState title="No stats returned yet"
          body="The server answered, but with no counts. They will appear here once the admin stats endpoint reports them." />
      )}
      <View style={styles.tileGrid}>
        {shown.map(([k, label], i) => (
          <Rise key={k} index={i % 10}
            style={{ width: layout.mobile ? colWidth(2) : colWidth(layout.desktop ? 4 : 3) }}>
            <Glass strong={i < 2} style={styles.statCard}>
              <BarChart3 size={20} color={i % 3 === 1 ? t.coral : i % 3 === 2 ? t.ice : t.mint} />
              <AnimatedCounter value={stats.data?.[k] ?? 0}
                style={{ fontFamily: FONT_DISPLAY, fontSize: 26, color: t.ink }} />
              <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>{label}</Text>
            </Glass>
          </Rise>
        ))}
      </View>
    </View>
  );
}

/* ---------------- YouTube channel + stream key ---------------- */
function ChannelSettings() {
  const { t } = useStore();
  const settings = useFetch(() => api.settings(), []);
  const streamInfo = useFetch(() => api.adminLiveStreamInfo(), []);
  const [url, setUrl] = useState('');
  const [streamKey, setStreamKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [resolved, setResolved] = useState('');
  useEffect(() => {
    if (settings.data?.channelUrl && !url) setUrl(settings.data.channelUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.data]);

  const resolveAndSave = async () => {
    const channelUrl = url.trim();
    if (!channelUrl) { setNotice('Paste the channel URL first.'); return; }
    setBusy('resolve'); setNotice(''); setResolved('');
    try {
      const r = await api.adminYoutubeResolve(channelUrl);
      await api.adminSettingsSave({ channelUrl });
      const title = r.channelTitle ?? r.title ?? 'Channel';
      const count = r.videoCount ?? r.videos?.length;
      setResolved(
        `${title}${r.channelId ? ` · ${r.channelId}` : ''}`
        + `${typeof count === 'number' ? ` · ${count} videos found` : ''}. Saved — videos now show in the app.`,
      );
      settings.refresh();
    } catch (e) {
      setNotice(errText(e, 'Could not resolve that channel. Check the URL and try again.'));
    } finally { setBusy(''); }
  };
  const saveKey = async () => {
    if (!streamKey.trim()) { setNotice('Paste the stream key first.'); return; }
    setBusy('key'); setNotice('');
    try {
      await api.adminSettingsSave({ youtubeStreamKey: streamKey.trim() });
      setStreamKey('');
      setResolved('Stream key saved securely on the server. It is never shown again here.');
      settings.refresh();
    } catch (e) {
      setNotice(errText(e, 'Stream key did not save.'));
    } finally { setBusy(''); }
  };

  const keySet = settings.data?.youtubeStreamKeySet ?? streamInfo.data?.youtubeStreamKeySet
    ?? streamInfo.data?.streamKeySet;
  return (
    <View style={{ gap: 16 }}>
      <Glass strong style={{ padding: 20, gap: 6 }}>
        <View style={styles.rowCenter}>
          <Youtube size={24} color={t.coral} />
          <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>YouTube channel</Text>
        </View>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20, marginBottom: 10 }}>
          Paste the channel URL (for example youtube.com/@YourChannel). We resolve it,
          save it, and the Videos screen fills with the channel&apos;s lessons.
          {settings.data?.channelTitle ? ` Currently connected: ${settings.data.channelTitle}.` : ''}
        </Text>
        <Field label="Channel URL" value={url} onChangeText={setUrl}
          placeholder="https://www.youtube.com/@…" autoCapitalize="none"
          keyboardType="url" returnKeyType="done" onSubmitEditing={resolveAndSave} />
        <PrimaryButton label="Resolve & save channel" loading={busy === 'resolve'}
          onPress={resolveAndSave} />
        {resolved ? <Notice text={resolved} /> : null}
        <Notice text={notice} tone="error" />
      </Glass>

      <Glass style={{ padding: 20, gap: 6 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>
          YouTube live stream key
        </Text>
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20, marginBottom: 10 }}>
          {keySet
            ? 'A stream key is already saved on the server. Paste a new one only to replace it.'
            : 'No stream key saved yet. It is stored only on the server and never displayed.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field label="Stream key" value={streamKey} onChangeText={setStreamKey}
              placeholder="Paste stream key" secureTextEntry={!showKey} autoCapitalize="none" />
          </View>
          <Press onPress={() => setShowKey((v) => !v)} label={showKey ? 'Hide stream key' : 'Show stream key'}>
            <View style={[styles.iconBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
              {showKey ? <EyeOff size={20} color={t.muted} /> : <Eye size={20} color={t.muted} />}
            </View>
          </Press>
        </View>
        <PrimaryButton label="Save stream key" loading={busy === 'key'} onPress={saveKey} />
        {(streamInfo.data?.streamUrl || streamInfo.data?.ingestUrl) && (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, marginTop: 10 }}>
            Ingest URL: {streamInfo.data.streamUrl ?? streamInfo.data.ingestUrl}
          </Text>
        )}
        <SectionTitle>How to stream to YouTube</SectionTitle>
        {[
          'Open YouTube Studio on a computer and choose Create → Go live.',
          'In the Stream tab, copy the stream key and paste it above, then save.',
          'In OBS (or your streaming app), set the service to YouTube and paste the same stream key.',
          'Start streaming in OBS, then press Go Live in YouTube Studio. Students see a LIVE NOW banner in Videos automatically.',
          'Never share the stream key with students — anyone with it can stream to the channel.',
        ].map((step, i) => (
          <View key={i} style={[styles.rowCenter, { alignItems: 'flex-start', marginBottom: 8 }]}>
            <View style={[styles.stepNum, { backgroundColor: t.mint }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: t.onAccent }}>{i + 1}</Text>
            </View>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 20, flex: 1 }}>
              {step}
            </Text>
          </View>
        ))}
        {streamInfo.data?.instructions ? (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            {streamInfo.data.instructions}
          </Text>
        ) : null}
      </Glass>
    </View>
  );
}

/* ---------------- Users ---------------- */
function UsersAdmin() {
  const { t, user: me } = useStore();
  const data = useFetch(() => api.adminUsers(), []);
  const [users, setUsers] = useState<User[]>([]);
  const [notice, setNotice] = useState('');
  useEffect(() => { if (data.data) setUsers(data.data); }, [data.data]);
  const canEdit = isAdmin(me);

  const update = async (u: User, patch: Partial<{ role: Role; disabled: boolean }>) => {
    const before = u;
    setUsers((all) => all.map((x) => (x.id === u.id ? { ...x, ...patch } : x)));
    try {
      const r = await api.adminUpdateUser(u.id, patch);
      if (r.user) setUsers((all) => all.map((x) => (x.id === u.id ? r.user : x)));
    } catch (e) {
      setUsers((all) => all.map((x) => (x.id === u.id ? before : x)));
      setNotice(errText(e, 'User update did not save.'));
    }
  };

  return (
    <View>
      {!canEdit && (
        <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20, marginBottom: 12 }}>
          You can see the user list as a teacher. Role changes and disabling accounts
          are admin-only.
        </Text>
      )}
      <Notice text={notice} tone="error" />
      {data.loading && <><Skeleton /><Skeleton /></>}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && users.length === 0 && (
        <EmptyState title="No users yet" body="Students appear here as they sign up." />
      )}
      <View style={{ gap: 12 }}>
        {users.map((u) => (
          <Glass key={u.id} strong={u.disabled} style={[styles.userCard,
            u.disabled ? { borderColor: t.coral } : null]}>
            <View style={styles.rowCenter}>
              <View style={[styles.avatar, { backgroundColor: t.mint }]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.onAccent }}>
                  {(u.name || 'S').trim().slice(0, 1).toUpperCase()}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <View style={[styles.rowCenter, { gap: 8 }]}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>{u.name}</Text>
                  <RoleBadge role={u.role} />
                  {u.disabled && (
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 11, color: t.coral }}>DISABLED</Text>
                  )}
                </View>
                <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                  {u.email} · Class {u.classLevel}
                  {typeof u.xp === 'number' ? ` · ${u.xp} XP` : ''}
                </Text>
              </View>
            </View>
            {canEdit && u.id !== me?.id && (
              <View style={[styles.rowCenter, { flexWrap: 'wrap' }]}>
                {(['student', 'teacher', 'admin'] as Role[]).map((r) => (
                  <Chip key={r} label={r[0].toUpperCase() + r.slice(1)}
                    active={(u.role ?? 'student') === r}
                    onPress={() => update(u, { role: r })} />
                ))}
                <View style={styles.rowCenter}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>Disabled</Text>
                  <Switch value={!!u.disabled}
                    onValueChange={(v) => update(u, { disabled: v })}
                    accessibilityLabel={`Disable ${u.name}`}
                    trackColor={{ true: t.coral, false: t.border }} thumbColor="#FFFFFF" />
                </View>
              </View>
            )}
          </Glass>
        ))}
      </View>
    </View>
  );
}

/* ---------------- Announcements ---------------- */
function AnnouncementsAdmin() {
  const { t } = useStore();
  const data = useFetch(() => api.announcements(), []);
  const [items, setItems] = useState<Announcement[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [pinned, setPinned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => { if (data.data) setItems(data.data); }, [data.data]);

  const create = async () => {
    if (!title.trim() || !body.trim()) { setNotice('Add a title and a message.'); return; }
    setBusy(true); setNotice('');
    try {
      const r = await api.adminAnnouncementCreate({ title: title.trim(), body: body.trim(), pinned });
      setItems((all) => [r.announcement, ...all]);
      setTitle(''); setBody(''); setPinned(false);
    } catch (e) {
      setNotice(errText(e, 'Announcement did not publish.'));
    } finally { setBusy(false); }
  };
  const remove = async (a: Announcement) => {
    try {
      await api.adminAnnouncementDelete(a.id);
      setItems((all) => all.filter((x) => x.id !== a.id));
    } catch (e) {
      setNotice(errText(e, 'Delete did not work.'));
    }
  };
  return (
    <View style={{ gap: 14 }}>
      <Glass strong style={{ padding: 20, gap: 4 }}>
        <Field label="Title" value={title} onChangeText={setTitle}
          placeholder="e.g. Mock test on Sunday" />
        <Field label="Message" value={body} onChangeText={setBody}
          placeholder="What should every student know?" multiline />
        <View style={styles.rowCenter}>
          <Pin size={17} color={pinned ? t.coral : t.muted} />
          <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: t.ink, flex: 1 }}>
            Pin to the top of Home
          </Text>
          <Switch value={pinned} onValueChange={setPinned} accessibilityLabel="Pin announcement"
            trackColor={{ true: t.coral, false: t.border }} thumbColor="#FFFFFF" />
        </View>
        <View style={{ height: 10 }} />
        <PrimaryButton label="Publish announcement" loading={busy} onPress={create} />
        <Notice text={notice} tone="error" />
      </Glass>
      {data.loading && <Skeleton />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && items.length === 0 && (
        <EmptyState title="No announcements yet" body="Published announcements show on every student's Home." />
      )}
      {items.map((a) => (
        <Glass key={a.id} strong={!!a.pinned}
          style={[styles.userCard, a.pinned ? { borderColor: t.coral } : null]}>
          <View style={styles.rowCenter}>
            <Megaphone size={18} color={a.pinned ? t.coral : t.mint} />
            <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink, flex: 1 }}>{a.title}</Text>
            <Press onPress={() => remove(a)} label={`Delete announcement ${a.title}`}>
              <View style={[styles.iconBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Trash2 size={18} color={t.danger} />
              </View>
            </Press>
          </View>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>{a.body}</Text>
          {a.createdAt ? (
            <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint }}>{fmtWhen(a.createdAt)}</Text>
          ) : null}
        </Glass>
      ))}
    </View>
  );
}

/* ---------------- Assignments (teacher) ---------------- */
function AssignmentsAdmin() {
  const { t, profile } = useStore();
  const [cls, setCls] = useState(profile.classLevel);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [items, setItems] = useState<Assignment[]>([]);
  const subjects = useSubjects(cls);
  const data = useFetch(() => api.assignments(cls), [cls]);
  useEffect(() => { if (data.data) setItems(data.data); }, [data.data]);

  const create = async () => {
    if (!title.trim()) { setNotice('Give the assignment a title.'); return; }
    const due = dueDate.trim()
      ? new Date(`${dueDate.trim()}T23:59:00`).toISOString() : undefined;
    if (dueDate.trim() && Number.isNaN(new Date(due as string).getTime())) {
      setNotice('Due date must look like 2026-12-20.');
      return;
    }
    setBusy(true); setNotice('');
    try {
      const r = await api.adminAssignmentCreate({
        title: title.trim(), description: description.trim() || undefined,
        classLevel: cls, subject: subject || undefined, dueDate: due,
      });
      setItems((all) => [r.assignment, ...all]);
      setTitle(''); setDescription(''); setDueDate('');
    } catch (e) {
      setNotice(errText(e, 'Assignment did not save.'));
    } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
          <Chip key={c} label={`Class ${c}`} active={cls === c} onPress={() => setCls(c)} />
        ))}
      </ScrollView>
      <Glass strong style={{ padding: 20, gap: 4 }}>
        <Field label="Title" value={title} onChangeText={setTitle}
          placeholder="e.g. Chapter 4 exercises 1–10" />
        <Field label="Details (optional)" value={description} onChangeText={setDescription}
          placeholder="Instructions for students" multiline />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
          <Chip label="Any subject" active={!subject} onPress={() => setSubject('')} />
          {subjects.map((s) => (
            <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
          ))}
        </ScrollView>
        <Field label="Due date (YYYY-MM-DD, optional)" value={dueDate} onChangeText={setDueDate}
          placeholder="2026-12-20" autoCapitalize="none" />
        <PrimaryButton label={`Set for Class ${cls}`} loading={busy} onPress={create} />
        <Notice text={notice} tone="error" />
      </Glass>
      {data.loading && <Skeleton />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && items.length === 0 && (
        <EmptyState title={`No Class ${cls} assignments`}
          body="Assignments you set appear here and on students' Home." />
      )}
      {items.map((a) => (
        <Glass key={a.id} style={styles.userCard}>
          <View style={styles.rowCenter}>
            <ClipboardList size={19} color={t.ice} />
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink, flex: 1 }}>{a.title}</Text>
          </View>
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19 }}>
            {[a.subject, fmtDay(a.dueDate)].filter(Boolean).join(' · ')}
            {a.description ? `\n${a.description}` : ''}
          </Text>
        </Glass>
      ))}
    </View>
  );
}

/* ---------------- Timetable editor ---------------- */
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function TimetableAdmin() {
  const { t, profile } = useStore();
  const [cls, setCls] = useState(profile.classLevel);
  const [rows, setRows] = useState<TimetableEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const data = useFetch(() => api.timetable(cls), [cls]);
  useEffect(() => { if (data.data) setRows(data.data); }, [data.data]);

  const setRow = (i: number, patch: Partial<TimetableEntry>) =>
    setRows((all) => all.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = async () => {
    const entries = rows.filter((r) => r.day.trim() && r.subject.trim());
    setBusy(true); setNotice('');
    try {
      await api.adminTimetableSave(cls, entries);
      setNotice(`Class ${cls} timetable saved (${entries.length} entries).`);
    } catch (e) {
      setNotice(errText(e, 'Timetable did not save.'));
    } finally { setBusy(false); }
  };
  const smallInput = (
    label: string, value: string, onChange: (v: string) => void, flex = 1,
  ) => (
    <TextInput value={value} onChangeText={onChange} placeholder={label}
      placeholderTextColor={t.faint} accessibilityLabel={label}
      style={[styles.smallInput, {
        flex, backgroundColor: t.input, borderColor: t.border, color: t.ink,
      }]} />
  );
  return (
    <View style={{ gap: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 }}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
          <Chip key={c} label={`Class ${c}`} active={cls === c} onPress={() => setCls(c)} />
        ))}
      </ScrollView>
      {data.loading && <Skeleton />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && rows.length === 0 && (
        <EmptyState title={`No Class ${cls} timetable yet`}
          body="Add rows below — one per period — then save." />
      )}
      {rows.map((r, i) => (
        <Glass key={i} style={{ padding: 14, gap: 10 }}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}>
            {DAYS.map((d) => (
              <Chip key={d} label={d.slice(0, 3)} active={r.day === d}
                onPress={() => setRow(i, { day: d })} />
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {smallInput('Time e.g. 9:00 AM', r.time, (v) => setRow(i, { time: v }), 1)}
            {smallInput('Subject', r.subject, (v) => setRow(i, { subject: v }), 1.4)}
            {smallInput('Teacher (optional)', r.teacher ?? '', (v) => setRow(i, { teacher: v }), 1.2)}
            <Press onPress={() => setRows((all) => all.filter((_, j) => j !== i))}
              label={`Remove row ${i + 1}`}>
              <View style={[styles.iconBtn, { backgroundColor: t.chip, borderColor: t.border }]}>
                <Trash2 size={18} color={t.danger} />
              </View>
            </Press>
          </View>
        </Glass>
      ))}
      <PrimaryButton label="Add a period"
        onPress={() => setRows((all) => [...all, { day: 'Monday', time: '', subject: '' }])} />
      <PrimaryButton label={`Save Class ${cls} timetable`} loading={busy} onPress={save} />
      <Notice text={notice} tone={notice.includes('saved') ? 'ok' : 'error'} />
    </View>
  );
}

/* ---------------- Live manager ---------------- */
function LiveAdmin({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const [title, setTitle] = useState('');
  const [cls, setCls] = useState(profile.classLevel);
  const [subject, setSubject] = useState('');
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const subjects = useSubjects(cls);
  const data = useFetch(() => api.live(), []);

  const create = async (startNow: boolean) => {
    if (!title.trim()) { setNotice('Give the class a title.'); return; }
    let scheduledAt: string | undefined;
    if (!startNow && when.trim()) {
      const d = new Date(when.trim().replace(' ', 'T'));
      if (Number.isNaN(d.getTime())) {
        setNotice('Scheduled time must look like 2026-12-20 17:00.');
        return;
      }
      scheduledAt = d.toISOString();
    }
    setBusy(startNow ? 'start' : 'schedule'); setNotice('');
    try {
      const { session } = await api.adminLiveCreate({
        title: title.trim(), classLevel: cls,
        subject: subject || undefined,
        scheduledAt: startNow ? new Date().toISOString() : scheduledAt,
      });
      setTitle(''); setWhen('');
      if (startNow) {
        const started = await api.adminLiveStart(session.id).catch(() => ({ session }));
        nav.push({ name: 'liveRoom', session: started.session ?? session });
      } else {
        setNotice('Class scheduled. Students see it under Upcoming.');
        data.refresh();
      }
    } catch (e) {
      setNotice(errText(e, 'Live class did not save.'));
    } finally { setBusy(''); }
  };
  const act = async (s: LiveSession, kind: 'start' | 'end') => {
    setBusy(`${kind}-${s.id}`); setNotice('');
    try {
      if (kind === 'start') {
        const r = await api.adminLiveStart(s.id);
        nav.push({ name: 'liveRoom', session: r.session ?? s });
      } else {
        await api.adminLiveEnd(s.id);
        data.refresh();
      }
    } catch (e) {
      setNotice(errText(e, `Could not ${kind} the class.`));
    } finally { setBusy(''); }
  };
  const row = (s: LiveSession, buttons: React.ReactNode) => (
    <Glass key={s.id} strong={s.status === 'live'}
      style={[styles.userCard, s.status === 'live' ? { borderColor: t.coral } : null]}>
      <View style={styles.rowCenter}>
        <Radio size={19} color={s.status === 'live' ? t.coral : t.ice} />
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink, flex: 1 }}>{s.title}</Text>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 11, color: s.status === 'live' ? t.coral : t.muted }}>
          {s.status.toUpperCase()}
        </Text>
      </View>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
        {[s.classLevel ? `Class ${s.classLevel}` : null, s.subject,
          s.scheduledAt ? fmtWhen(s.scheduledAt) : null].filter(Boolean).join(' · ')}
      </Text>
      <View style={[styles.rowCenter, { flexWrap: 'wrap' }]}>{buttons}</View>
    </Glass>
  );
  const smallBtn = (label: string, onPress: () => void, coral?: boolean) => (
    <Press onPress={onPress} label={label}>
      <View style={[styles.smallBtn, { backgroundColor: coral ? t.coral : t.mint }]}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: coral ? '#2A0B06' : t.onAccent }}>
          {label}
        </Text>
      </View>
    </Press>
  );
  return (
    <View style={{ gap: 14 }}>
      <Glass strong style={{ padding: 20, gap: 4 }}>
        <Field label="Class title" value={title} onChangeText={setTitle}
          placeholder="e.g. Algebra doubt session" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
            <Chip key={c} label={`Class ${c}`} active={cls === c} onPress={() => setCls(c)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, marginBottom: 14 }}>
          <Chip label="Any subject" active={!subject} onPress={() => setSubject('')} />
          {subjects.map((s) => (
            <Chip key={s} label={s} active={subject === s} onPress={() => setSubject(s)} />
          ))}
        </ScrollView>
        <Field label="Schedule for (YYYY-MM-DD HH:MM, optional)" value={when}
          onChangeText={setWhen} placeholder="2026-12-20 17:00" autoCapitalize="none" />
        <View style={{ gap: 10 }}>
          <PrimaryButton coral label="Create & go live now" loading={busy === 'start'}
            onPress={() => create(true)} />
          <PrimaryButton label="Schedule class" loading={busy === 'schedule'}
            onPress={() => create(false)} />
        </View>
        <Notice text={notice} tone={notice.includes('scheduled') ? 'ok' : 'error'} />
      </Glass>
      {data.loading && <Skeleton />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {(data.data?.live.length ?? 0) > 0 && <SectionTitle>Live now</SectionTitle>}
      {data.data?.live.map((s) => row(s, <>
        {smallBtn('Join room', () => nav.push({ name: 'liveRoom', session: s }))}
        {smallBtn('End class', () => act(s, 'end'), true)}
      </>))}
      {(data.data?.upcoming.length ?? 0) > 0 && <SectionTitle>Upcoming</SectionTitle>}
      {data.data?.upcoming.map((s) => row(s, <>
        {smallBtn('Start now', () => act(s, 'start'), true)}
      </>))}
      {(data.data?.past.length ?? 0) > 0 && <SectionTitle>Past</SectionTitle>}
      {data.data?.past.map((s) => row(s, null))}
      {!data.loading && !data.error
        && !(data.data?.live.length || data.data?.upcoming.length || data.data?.past.length) && (
        <EmptyState title="No live classes yet"
          body="Create one above — students get a Join button the moment it starts." />
      )}
    </View>
  );
}

/* ---------------- Moderation ---------------- */
function Moderation({ nav }: { nav: Nav }) {
  const { t } = useStore();
  const data = useFetch(() => api.adminCommunityReports(), []);
  const [notice, setNotice] = useState('');
  const [handled, setHandled] = useState<string[]>([]);
  const act = async (postId: string, kind: 'pin' | 'delete') => {
    try {
      if (kind === 'pin') await api.adminCommunityPin(postId, true);
      else await api.adminCommunityDelete(postId);
      setHandled((h) => [...h, postId]);
      setNotice(kind === 'pin' ? 'Post pinned.' : 'Post deleted.');
    } catch (e) {
      setNotice(errText(e, 'Moderation action did not save.'));
    }
  };
  const reports = (data.data ?? []).filter((r) => !handled.includes(r.postId));
  return (
    <View style={{ gap: 14 }}>
      <PrimaryButton label="Open community feed"
        onPress={() => nav.push({ name: 'community' })} />
      <Notice text={notice} tone={notice.includes('did not') ? 'error' : 'ok'} />
      {data.loading && <Skeleton />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && reports.length === 0 && (
        <EmptyState title="Reports queue is clear"
          body="When students report a post it lands here for pin or delete." />
      )}
      {reports.map((r) => (
        <Glass key={r.id} style={styles.userCard}>
          <View style={styles.rowCenter}>
            <Flag size={18} color={t.coral} />
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, flex: 1 }}>
              Reported post{r.authorName ? ` by ${r.authorName}` : ''}
            </Text>
            {r.createdAt ? (
              <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint }}>
                {fmtWhen(r.createdAt)}
              </Text>
            ) : null}
          </View>
          {r.postText ? (
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, lineHeight: 20 }}>
              “{r.postText}”
            </Text>
          ) : null}
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted }}>
            {[r.reporterName ? `Reported by ${r.reporterName}` : null, r.reason]
              .filter(Boolean).join(' · ') || 'No reason given.'}
          </Text>
          <View style={[styles.rowCenter, { flexWrap: 'wrap' }]}>
            <Press onPress={() => act(r.postId, 'pin')} label="Pin reported post">
              <View style={[styles.smallBtn, { backgroundColor: t.mint }]}>
                <Pin size={15} color={t.onAccent} />
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: t.onAccent }}>Pin post</Text>
              </View>
            </Press>
            <Press onPress={() => act(r.postId, 'delete')} label="Delete reported post">
              <View style={[styles.smallBtn, { backgroundColor: t.coral }]}>
                <Trash2 size={15} color="#2A0B06" />
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: '#2A0B06' }}>Delete post</Text>
              </View>
            </Press>
          </View>
        </Glass>
      ))}
    </View>
  );
}


/* ---------------- App updates (owner) ---------------- */
function AdminToggle({ label, body, value, onChange, coral }: {
  label: string; body?: string; value: boolean;
  onChange: (v: boolean) => void; coral?: boolean;
}) {
  const { t } = useStore();
  return (
    <View style={[styles.rowCenter, { paddingVertical: 8 }]}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: t.ink }}>{label}</Text>
        {body ? (
          <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 18 }}>
            {body}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={label}
        trackColor={{ true: coral ? t.coral : t.mint, false: t.border }}
        thumbColor="#FFFFFF" />
    </View>
  );
}

const VERSION_RE = /^\d+(\.\d+)*$/;

function UpdatesAdmin() {
  const { t } = useStore();
  const { refresh } = useSite();
  const data = useFetch(() => api.appVersion(), []);
  const [currentServerVersion, setCurrentServerVersion] = useState('');
  const [latestApkVersion, setLatestApkVersion] = useState('');
  const [minSupportedVersion, setMinSupportedVersion] = useState('');
  const [apkUrl, setApkUrl] = useState('');
  const [changelog, setChangelog] = useState('');
  const [forceUpdate, setForceUpdate] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<string | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'ok' | 'error'>('ok');

  useEffect(() => {
    if (data.data && !loaded) {
      setCurrentServerVersion(data.data.currentServerVersion);
      setLatestApkVersion(data.data.latestApkVersion);
      setMinSupportedVersion(data.data.minSupportedVersion);
      setApkUrl(data.data.apkUrl);
      setChangelog(data.data.changelog);
      setForceUpdate(data.data.forceUpdate);
      setUpdatedAt(data.data.updatedAt);
      setLoaded(true);
    }
  }, [data.data, loaded]);

  const save = async () => {
    const versions: [string, string][] = [
      ['Current server version', currentServerVersion.trim()],
      ['Latest APK version', latestApkVersion.trim()],
      ['Minimum supported version', minSupportedVersion.trim()],
    ];
    const bad = versions.find(([, v]) => v && !VERSION_RE.test(v.replace(/^v/i, '')));
    if (bad) {
      setNoticeTone('error');
      setNotice(`${bad[0]} must look like 1.2.0 (numbers and dots only).`);
      return;
    }
    const url = apkUrl.trim();
    if (url && !/^(https?:\/\/|\/)/i.test(url)) {
      setNoticeTone('error');
      setNotice('APK download URL must start with https:// (or be a site path like /downloads/app.apk).');
      return;
    }
    setBusy(true); setNotice('');
    try {
      const saved = await api.adminAppVersionSave({
        currentServerVersion: currentServerVersion.trim().replace(/^v/i, ''),
        latestApkVersion: latestApkVersion.trim().replace(/^v/i, ''),
        minSupportedVersion: minSupportedVersion.trim().replace(/^v/i, ''),
        apkUrl: url,
        changelog: changelog.trim(),
        forceUpdate,
      });
      setCurrentServerVersion(saved.currentServerVersion);
      setLatestApkVersion(saved.latestApkVersion);
      setMinSupportedVersion(saved.minSupportedVersion);
      setApkUrl(saved.apkUrl);
      setChangelog(saved.changelog);
      setForceUpdate(saved.forceUpdate);
      setUpdatedAt(saved.updatedAt);
      setNoticeTone('ok');
      setNotice('Update settings saved. Students on older versions will be prompted.');
      void refresh();
    } catch (e) {
      setNoticeTone('error');
      setNotice(errText(e, 'Update settings did not save.'));
    } finally { setBusy(false); }
  };

  if (data.loading) return <><Skeleton /><Skeleton /></>;
  if (data.error) return <ErrorState message={data.error} onRetry={data.retry} />;
  return (
    <Glass strong style={{ padding: 20, gap: 4 }}>
      <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>
        App updates
      </Text>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20, marginBottom: 10 }}>
        This device is running v{APP_VERSION}. Website visitors on an older
        bundle get a reload banner; app installs older than the latest APK
        get an update popup.
        {updatedAt ? ` Last saved ${fmtWhen(updatedAt)}.` : ''}
      </Text>
      <Field label="Current server version (website)" value={currentServerVersion}
        onChangeText={setCurrentServerVersion} placeholder="e.g. 1.1.0"
        autoCapitalize="none" keyboardType="numbers-and-punctuation" />
      <Field label="Latest APK version (app)" value={latestApkVersion}
        onChangeText={setLatestApkVersion} placeholder="e.g. 1.1.0"
        autoCapitalize="none" keyboardType="numbers-and-punctuation" />
      <Field label="Minimum supported version" value={minSupportedVersion}
        onChangeText={setMinSupportedVersion} placeholder="e.g. 1.0.0"
        autoCapitalize="none" keyboardType="numbers-and-punctuation" />
      <Field label="APK download URL" value={apkUrl} onChangeText={setApkUrl}
        placeholder="https://…/success-squad.apk" autoCapitalize="none"
        keyboardType="url" />
      <Field label="Changelog (shown in the update popup)" value={changelog}
        onChangeText={setChangelog} placeholder="What is new in this version?"
        multiline />
      <AdminToggle coral label="Force update"
        body="The update popup/banner cannot be dismissed. Installs below the minimum version are always forced."
        value={forceUpdate} onChange={setForceUpdate} />
      <View style={{ height: 10 }} />
      <PrimaryButton label="Save update settings" loading={busy} onPress={save} />
      <Notice text={notice} tone={noticeTone} />
    </Glass>
  );
}

/* ---------------- Website controls (owner) ---------------- */
const FEATURE_LABELS: [SiteFeatureKey, string, string][] = [
  ['videos', 'Videos', 'YouTube lessons in nav, Home and More'],
  ['live', 'Live classes', 'Live class list and rooms'],
  ['community', 'Community', 'Community feed'],
  ['games', 'Games', 'Chess, Sudoku, 2048 and the rest'],
  ['tools', 'More tools', 'Planner, focus, formulas and tool screens'],
  ['books', 'Books', 'Books tab and book lists'],
  ['papers', 'Papers', 'Sample papers and previous-year papers'],
];
const BANNER_COLOUR_LABELS: [SiteBannerColour, string][] = [
  ['mint', 'Mint'], ['coral', 'Coral'], ['ice', 'Ice'],
  ['violet', 'Violet'], ['teal', 'Teal'],
];

function WebsiteAdmin() {
  const { t } = useStore();
  const { refresh } = useSite();
  const data = useFetch(() => api.siteConfig(), []);
  const [config, setConfig] = useState<SiteConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'ok' | 'error'>('ok');
  useEffect(() => {
    if (data.data && !config) setConfig(data.data);
  }, [data.data, config]);

  if (data.loading) return <><Skeleton /><Skeleton /></>;
  if (data.error) return <ErrorState message={data.error} onRetry={data.retry} />;
  if (!config) return <><Skeleton /><Skeleton /></>;

  const patch = (p: Partial<SiteConfig>) =>
    setConfig((c) => (c ? { ...c, ...p } : c));
  const setSection = (i: number, p: Partial<SiteCustomSection>) =>
    patch({
      customSections: config.customSections.map(
        (s, j) => (j === i ? { ...s, ...p } : s)),
    });
  const moveSection = (i: number, dir: -1 | 1) => {
    const next = [...config.customSections];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    patch({ customSections: next });
  };
  const addSection = () => patch({
    customSections: [...config.customSections, {
      id: `section-${Date.now()}-${config.customSections.length}`,
      title: '', text: '', buttonText: '', buttonLink: '',
    }],
  });

  const save = async () => {
    setBusy(true); setNotice('');
    try {
      const saved = await api.adminSiteConfigSave({
        features: config.features,
        banner: {
          ...config.banner,
          title: config.banner.title.trim(),
          text: config.banner.text.trim(),
          link: config.banner.link.trim(),
        },
        customSections: config.customSections.map((s) => ({
          ...s,
          title: s.title.trim(), text: s.text.trim(),
          buttonText: s.buttonText.trim(), buttonLink: s.buttonLink.trim(),
        })),
        maintenance: {
          ...config.maintenance,
          message: config.maintenance.message.trim(),
        },
      });
      setConfig(saved);
      setNoticeTone('ok');
      setNotice('Website controls saved. The app and website now use these settings.');
      void refresh();
    } catch (e) {
      setNoticeTone('error');
      setNotice(errText(e, 'Website controls did not save.'));
    } finally { setBusy(false); }
  };

  const iconBtn = (
    label: string, onPress: () => void, icon: React.ReactNode, disabled?: boolean,
  ) => (
    <Press onPress={onPress} label={label} disabled={disabled}>
      <View style={[styles.smallIconBtn, {
        backgroundColor: t.chip, borderColor: t.border,
        opacity: disabled ? 0.35 : 1,
      }]}>
        {icon}
      </View>
    </Press>
  );

  return (
    <View style={{ gap: 16 }}>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20 }}>
        Turn whole parts of the app and website on or off, put a banner and
        your own sections on Home, or switch on maintenance mode.
        {config.updatedAt ? ` Last saved ${fmtWhen(config.updatedAt)}.` : ''}
      </Text>
      <PrimaryButton label="Save website controls" loading={busy} onPress={save} />
      <Notice text={notice} tone={noticeTone} />

      <Glass strong style={{ padding: 20, gap: 2 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>
          Features
        </Text>
        {FEATURE_LABELS.map(([key, label, body]) => (
          <AdminToggle key={key} label={label} body={body}
            value={config.features[key]}
            onChange={(v) => patch({ features: { ...config.features, [key]: v } })} />
        ))}
      </Glass>

      <Glass style={{ padding: 20, gap: 4 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>
          Home banner
        </Text>
        <AdminToggle label="Show banner on Home"
          value={config.banner.enabled}
          onChange={(v) => patch({ banner: { ...config.banner, enabled: v } })} />
        <Field label="Banner title" value={config.banner.title}
          onChangeText={(v) => patch({ banner: { ...config.banner, title: v } })}
          placeholder="e.g. Board exam crash course" />
        <Field label="Banner text" value={config.banner.text}
          onChangeText={(v) => patch({ banner: { ...config.banner, text: v } })}
          placeholder="One or two lines students should read" multiline />
        <Field label="Banner link (optional, tap opens it)" value={config.banner.link}
          onChangeText={(v) => patch({ banner: { ...config.banner, link: v } })}
          placeholder="https://…" autoCapitalize="none" keyboardType="url" />
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 8 }}>
          Banner colour
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {BANNER_COLOUR_LABELS.map(([colour, label]) => (
            <Chip key={colour} label={label} active={config.banner.colour === colour}
              onPress={() => patch({ banner: { ...config.banner, colour } })} />
          ))}
        </View>
      </Glass>

      <View style={{ gap: 12 }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>
          Custom Home sections
        </Text>
        {config.customSections.length === 0 && (
          <EmptyState title="No custom sections yet"
            body="Add a section and it appears on every student's Home, in the order shown here." />
        )}
        {config.customSections.map((section, i) => (
          <Glass key={section.id} style={{ padding: 18, gap: 4 }}>
            <View style={[styles.rowCenter, { marginBottom: 8 }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, flex: 1 }}>
                Section {i + 1}
              </Text>
              {iconBtn(`Move section ${i + 1} up`, () => moveSection(i, -1),
                <ChevronUp size={19} color={t.ink} />, i === 0)}
              {iconBtn(`Move section ${i + 1} down`, () => moveSection(i, 1),
                <ChevronDown size={19} color={t.ink} />,
                i === config.customSections.length - 1)}
              {iconBtn(`Delete section ${i + 1}`,
                () => patch({
                  customSections: config.customSections.filter((_, j) => j !== i),
                }),
                <Trash2 size={18} color={t.danger} />)}
            </View>
            <Field label="Title" value={section.title}
              onChangeText={(v) => setSection(i, { title: v })}
              placeholder="Section title" />
            <Field label="Text" value={section.text}
              onChangeText={(v) => setSection(i, { text: v })}
              placeholder="What should students know?" multiline />
            <Field label="Button text (optional)" value={section.buttonText}
              onChangeText={(v) => setSection(i, { buttonText: v })}
              placeholder="e.g. Watch now" />
            <Field label="Button link (optional)" value={section.buttonLink}
              onChangeText={(v) => setSection(i, { buttonLink: v })}
              placeholder="https://…" autoCapitalize="none" keyboardType="url" />
          </Glass>
        ))}
        <PrimaryButton label="Add section" onPress={addSection} />
      </View>

      <Glass style={{ padding: 20, gap: 4, borderColor: config.maintenance.enabled ? t.coral : t.border }}>
        <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>
          Maintenance mode
        </Text>
        <AdminToggle coral label="Maintenance mode on"
          body="Students and teachers see only the maintenance message. Admins bypass it, so you can always turn it back off here."
          value={config.maintenance.enabled}
          onChange={(v) => patch({
            maintenance: { ...config.maintenance, enabled: v },
          })} />
        <Field label="Maintenance message" value={config.maintenance.message}
          onChangeText={(v) => patch({
            maintenance: { ...config.maintenance, message: v },
          })}
          placeholder="e.g. Back by 6 PM with new papers." multiline />
      </Glass>

      <PrimaryButton label="Save website controls" loading={busy} onPress={save} />
      <Notice text={notice} tone={noticeTone} />
    </View>
  );
}


/* ---------------- AI Tutor (Kilo key) ---------------- */
function AiAdmin() {
  const { t } = useStore();
  const data = useFetch(() => api.adminAiSettings(), []);
  const [key, setKey] = useState('');
  const [model, setModel] = useState('');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState('');
  const [noticeTone, setNoticeTone] = useState<'ok' | 'error'>('ok');
  useEffect(() => { if (data.data?.model && !model) setModel(data.data.model); }, [data.data, model]);
  const test = async () => {
    setTesting(true); setNotice('');
    try {
      const r = await api.adminAiTest();
      if (r.ok) {
        setNoticeTone('ok');
        setNotice(`Test passed in ${r.latencyMs ?? '?'}ms — Kilo answered "${r.answer}" (model ${r.model}${r.maskedKey ? `, key ${r.maskedKey}` : ', free no-key mode'}). AI Tutor is live for students.`);
      } else {
        setNoticeTone('error');
        setNotice(`Test failed: ${r.error}`);
      }
      data.refresh();
    } catch (e) {
      setNoticeTone('error');
      setNotice(errText(e, 'Test could not run. Is the new server deployed?'));
    } finally { setTesting(false); }
  };
  const save = async () => {
    if (!key.trim() && !model.trim()) { setNoticeTone('error'); setNotice('Nothing to save. AI already works in free no-key mode — paste a key only if you want your own Kilo account used.'); return; }
    setBusy(true); setNotice('');
    try {
      const saved = await api.adminAiSettingsSave({
        ...(key.trim() ? { kiloApiKey: key.trim() } : {}),
        ...(model.trim() ? { kiloModel: model.trim() } : {}),
      });
      setKey('');
      data.refresh();
      setNoticeTone('ok');
      setNotice(saved.maskedKey
        ? `Key saved (${saved.maskedKey}, model ${saved.model}). Now testing it live…`
        : `Saved (model ${saved.model}, free no-key mode). Now testing live…`);
      await test();
    } catch (e) {
      setNoticeTone('error');
      setNotice(errText(e, 'AI settings did not save.'));
    } finally { setBusy(false); }
  };
  if (data.loading) return <><Skeleton /><Skeleton /></>;
  if (data.error) return <ErrorState message={data.error} onRetry={data.retry} />;
  return (
    <Glass strong style={{ padding: 20, gap: 4 }}>
      <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 19, color: t.ink }}>AI Tutor (Kilo)</Text>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 20, marginBottom: 10 }}>
        {data.data?.maskedKey
          ? `Status: ON with your key — ${data.data.maskedKey} (${data.data.source === 'env' ? 'server env' : 'saved here'}), model ${data.data.model}. Tap Test AI to prove it works.`
          : `Status: ON — free no-key mode (model ${data.data?.model ?? 'kilo-auto/free'}). Nothing to paste. Tap Test AI to prove it works. Pasting your own Kilo key below is optional.`}
      </Text>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, lineHeight: 19, marginBottom: 10 }}>
        Free mode needs no key and survives redeploys (Kilo free limit: 200 questions/hour for the whole server). If you paste your own key, Render free storage wipes it on restart/redeploy and AI falls back to free mode automatically.
      </Text>
      <Field label="Kilo API key (optional)" value={key} onChangeText={setKey}
        placeholder="Optional — leave empty for free mode" autoCapitalize="none" secureTextEntry />
      <Field label="Model (optional)" value={model} onChangeText={setModel}
        placeholder="kilo-auto/free" autoCapitalize="none" />
      <View style={{ height: 10 }} />
      <PrimaryButton label="Save key + auto-test" loading={busy} onPress={save} />
      <View style={{ height: 10 }} />
      <PrimaryButton label="Test AI now" coral loading={testing} onPress={test} />
      <Notice text={notice} tone={noticeTone} />
    </Glass>
  );
}

/* ---------------- Admin shell ---------------- */
export function AdminScreen({ nav }: { nav: Nav }) {
  const { t, user } = useStore();
  const [section, setSection] = useState<Section>('overview');
  if (!isStaff(user)) {
    return (
      <Screen title="Admin" onBack={nav.pop}>
        <EmptyState title="Teachers and admins only"
          body="This panel manages the channel, users, announcements, assignments, timetable, live classes and moderation. Sign in with a teacher or admin account to use it." />
      </Screen>
    );
  }
  return (
    <Screen title="Admin panel"
      subtitle={`Signed in as ${user?.name} · ${user?.role === 'admin' ? 'Admin' : 'Teacher'}`}
      onBack={nav.pop}>
      <View style={[styles.rowCenter, { marginBottom: 14 }]}>
        <ShieldCheck size={20} color={t.mint} />
        <Text style={{ fontFamily: FONT_BODY, fontSize: 13, color: t.muted, flex: 1 }}>
          Everything here changes what students see in the app and on the website.
        </Text>
        <Users size={18} color={t.muted} />
        <CalendarClock size={18} color={t.muted} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, paddingVertical: 2, marginBottom: 18 }}>
        {SECTIONS.filter(([id]) => isAdmin(user)
          || (id !== 'updates' && id !== 'website' && id !== 'ai')).map(([id, label]) => (
          <Chip key={id} label={label} active={section === id} onPress={() => setSection(id)} />
        ))}
      </ScrollView>
      {section === 'overview' && <Overview />}
      {section === 'channel' && <ChannelSettings />}
      {section === 'users' && <UsersAdmin />}
      {section === 'announcements' && <AnnouncementsAdmin />}
      {section === 'assignments' && <AssignmentsAdmin />}
      {section === 'timetable' && <TimetableAdmin />}
      {section === 'live' && <LiveAdmin nav={nav} />}
      {section === 'moderation' && <Moderation nav={nav} />}
      {section === 'updates' && isAdmin(user) && <UpdatesAdmin />}
      {section === 'website' && isAdmin(user) && <WebsiteAdmin />}
      {section === 'ai' && isAdmin(user) && <AiAdmin />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tileGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  statCard: { padding: 18, gap: 6, marginBottom: 12 },
  userCard: { padding: 16, gap: 10, marginBottom: 4 },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  iconBtn: {
    width: 48, height: 48, borderRadius: 15, borderWidth: 1, marginBottom: 14,
    alignItems: 'center', justifyContent: 'center',
  },
  stepNum: {
    width: 24, height: 24, borderRadius: 12, marginTop: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  smallInput: {
    minHeight: 48, borderRadius: 13, borderWidth: 1, paddingHorizontal: 12,
    fontFamily: FONT_BODY, fontSize: 14,
  },
  smallIconBtn: {
    width: 44, height: 44, borderRadius: 13, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center',
  },
  smallBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44,
    paddingHorizontal: 16, borderRadius: 13, justifyContent: 'center',
  },
});
