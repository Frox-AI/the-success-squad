import React, { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from './text';
import {
  Bookmark, BookmarkCheck, BookOpen, ChevronRight, FileText,
} from 'lucide-react-native';
import { api, type Book } from './api';
import { useStore } from './theme';
import {
  Chip, EmptyState, ErrorState, Field, FONT_BODY, FONT_DISPLAY, FONT_MED, FONT_SEMI,
  Glass, Press, PrimaryButton, QuestionCard, Rise, Screen, Skeleton, subjectIcon,
  useFetch, useLayout, useSubjects,
} from './components';
import { AnimatedBar, colWidth } from './motion';
import {
  bookSourceUrl, recordAttempt, toggleBookmark, useBookmarks,
} from './features';
import type { Nav } from './nav';

export { QuestionCard };
export { ReaderScreen } from './features';

/** NCERT catalogue covers point at an archive.org thumbnail of an
 *  inside chapter page, not the book cover — render a generated
 *  title cover for NCERT books instead of a misleading page image. */
const isNcertBook = (b: Book) =>
  /ncert/i.test(b.source ?? '') || /archive\.org\/services\/img\/ncert-/i.test(b.coverUrl ?? '');

function GeneratedCover({ book, large = false }: { book: Book; large?: boolean }) {
  const { t } = useStore();
  const Icon = subjectIcon(book.subject);
  return (
    <View style={[
      large ? styles.coverLarge : styles.cover, styles.generatedCover,
      { backgroundColor: t.chip, borderColor: t.border },
    ]}>
      <Text style={{ fontFamily: FONT_SEMI, fontSize: large ? 13 : 10, color: t.mint, letterSpacing: 1.5 }}>
        NCERT
      </Text>
      <Icon size={large ? 54 : 34} color={t.mint} />
      <Text numberOfLines={large ? 4 : 3} style={{
        fontFamily: FONT_DISPLAY, fontSize: large ? 20 : 13, color: t.ink,
        textAlign: 'center', lineHeight: large ? 26 : 17, paddingHorizontal: 8,
      }}>
        {book.subject}
      </Text>
      <Text style={{ fontFamily: FONT_MED, fontSize: large ? 14 : 11, color: t.muted }}>
        Class {book.class}
      </Text>
    </View>
  );
}

/* ---------------- Books library: 2 / 3 / 4–5 column glass grid ---------------- */
export function BooksScreen({ nav }: { nav: Nav }) {
  const { t, profile, lastSubject } = useStore();
  const layout = useLayout();
  const [cls, setCls] = useState(profile.classLevel);
  const [subject, setSubject] = useState(lastSubject);
  const [bookQuery, setBookQuery] = useState('');
  const subjects = useSubjects(cls);
  const activeSubject = subjects.includes(subject) ? subject : subjects[0];
  const books = useFetch(() => api.books(cls, activeSubject, 24), [cls, activeSubject]);
  const visibleBooks = useMemo(() => {
    const q = bookQuery.trim().toLowerCase();
    const all = books.data?.books ?? [];
    return q ? all.filter((b) =>
      `${b.title} ${b.author ?? ''} ${b.publisher ?? ''}`.toLowerCase().includes(q)) : all;
  }, [books.data, bookQuery]);
  return (
    <Screen title="Books" subtitle="Ten books for every subject, every class. Read inside the app."
      onRefresh={books.refresh} refreshing={books.refreshing}>
      <Text style={[styles.filterLabel, { color: t.muted }]}>Class</Text>
      <View style={styles.wrapRow}>
        {Array.from({ length: 10 }, (_, i) => i + 1).map((c) => (
          <Chip key={c} label={`${c}`} active={cls === c} onPress={() => setCls(c)} />
        ))}
      </View>
      <Text style={[styles.filterLabel, { color: t.muted }]}>Subject</Text>
      <View style={[styles.wrapRow, { marginBottom: 18 }]}>
        {subjects.map((s) => (
          <Chip key={s} label={s} active={activeSubject === s} onPress={() => setSubject(s)} />
        ))}
      </View>
      <Field label="Search this shelf" value={bookQuery} onChangeText={setBookQuery}
        placeholder="Title or author" returnKeyType="search" />
      {books.loading && (
        <View style={styles.grid}>
          {Array.from({ length: layout.bookCols * 2 }).map((_, i) => (
            <View key={i} style={{ width: colWidth(layout.bookCols) }}>
              <Skeleton height={230} />
            </View>
          ))}
        </View>
      )}
      {books.error && <ErrorState message={books.error} onRetry={books.retry} />}
      {!books.loading && !books.error && visibleBooks.length === 0 && (
        <EmptyState title={bookQuery.trim() ? `No books match “${bookQuery.trim()}”` : 'No books here yet'}
          body={bookQuery.trim()
            ? `Nothing on the Class ${cls} ${activeSubject} shelf matches that search.`
            : `The Class ${cls} ${activeSubject} shelf is still being stocked. Try another subject, or check back shortly.`}
          actionLabel={bookQuery.trim() ? 'Clear search' : 'Try again'}
          onAction={() => (bookQuery.trim() ? setBookQuery('') : books.retry())} />
      )}
      {!books.loading && books.data && visibleBooks.length > 0 && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 12 }}>
          {visibleBooks.length} book{visibleBooks.length === 1 ? '' : 's'} · Class {cls} {activeSubject}
          {bookQuery.trim() ? ` matching “${bookQuery.trim()}”` : ''}
        </Text>
      )}
      <View style={styles.grid}>
        {visibleBooks.map((b, i) => (
          <Rise key={b.id} index={i % 10} style={{ width: colWidth(layout.bookCols) }}>
            <Press onPress={() => nav.push({ name: 'book', book: b })} label={b.title} shine tilt>
              <Glass style={styles.bookCard}>
                {isNcertBook(b) ? (
                  <GeneratedCover book={b} />
                ) : b.coverUrl ? (
                  <Image source={{ uri: b.coverUrl }} style={styles.cover} resizeMode="cover"
                    accessibilityLabel={`Cover of ${b.title}`} />
                ) : (
                  <View style={[styles.cover, styles.coverFallback, { backgroundColor: t.chip, borderColor: t.border }]}>
                    {React.createElement(subjectIcon(b.subject), { size: 34, color: t.mint })}
                  </View>
                )}
                <Text numberOfLines={3} style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, lineHeight: 19 }}>
                  {b.title}
                </Text>
                {b.author ? (
                  <Text numberOfLines={1} style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>{b.author}</Text>
                ) : null}
              </Glass>
            </Press>
          </Rise>
        ))}
      </View>
    </Screen>
  );
}

export function BookScreen({ nav, book }: { nav: Nav; book: Book }) {
  const { t } = useStore();
  const layout = useLayout();
  const bookmarks = useBookmarks();
  const sourceUrl = bookSourceUrl(book);
  const saved = bookmarks.items.some(
    (b) => b.kind === 'book' && (b.book?.id === book.id || (sourceUrl && b.url === sourceUrl)));
  const rows: [string, string | undefined][] = [
    ['Author', book.author], ['Publisher', book.publisher],
    ['Class', `Class ${book.class}`], ['Subject', book.subject],
    ['Type', book.type], ['Source', book.source],
  ];
  const cover = (
    <Glass strong style={{ padding: 22, alignItems: 'center', gap: 12 }}>
      {isNcertBook(book) ? (
        <GeneratedCover book={book} large />
      ) : book.coverUrl ? (
        <Image source={{ uri: book.coverUrl }} style={styles.coverLarge} resizeMode="cover"
          accessibilityLabel={`Cover of ${book.title}`} />
      ) : (
        <View style={[styles.coverLarge, styles.coverFallback, { backgroundColor: t.chip, borderColor: t.border }]}>
          <BookOpen size={52} color={t.mint} />
        </View>
      )}
      <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: t.ink, textAlign: 'center', lineHeight: 29 }}>
        {book.title}
      </Text>
    </Glass>
  );
  const detail = (
    <>
      <Glass style={{ padding: 20, gap: 10 }}>
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <View key={k} style={styles.metaRow}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted }}>{k}</Text>
            <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.ink, flex: 1, textAlign: 'right' }}>{v}</Text>
          </View>
        ))}
      </Glass>
      <View style={{ height: 16 }} />
      {sourceUrl ? (
        <PrimaryButton label="Read in the app" onPress={() => nav.push({
          name: 'reader', title: book.title, url: sourceUrl, kind: 'book',
          source: book.source ?? book.publisher,
          fallback: 'This book could not be opened inside the app right now. It may be temporarily unavailable from its source.',
        })} />
      ) : (
        <EmptyState title="Reading copy not attached yet"
          body="This title is catalogued, but its reading copy has not been linked yet. Check back soon." />
      )}
      <View style={{ height: 12 }} />
      <Press
        onPress={() => {
          void toggleBookmark({
            kind: 'book', title: book.title, url: sourceUrl || undefined,
            subject: book.subject, classLevel: book.class, book,
          });
        }}
        label={saved ? 'Remove from my library' : 'Save to my library'} shine>
        <Glass style={styles.saveRow}>
          {saved
            ? <BookmarkCheck size={22} color={t.mint} />
            : <Bookmark size={22} color={t.muted} />}
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: t.ink }}>
            {saved ? 'Saved in my library' : 'Save to my library'}
          </Text>
        </Glass>
      </Press>
    </>
  );
  return (
    <Screen title="Book" onBack={nav.pop}>
      {layout.desktop ? (
        <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>{cover}</View>
          <View style={{ flex: 1.4 }}>{detail}</View>
        </View>
      ) : (
        <>{cover}<View style={{ height: 14 }} />{detail}</>
      )}
    </Screen>
  );
}

/* ---------------- Practice (attempts feed Progress) ---------------- */
export function PracticeScreen({ nav }: { nav?: Nav }) {
  const { t, profile, lastSubject, setLastSubject } = useStore();
  const layout = useLayout();
  const subjects = useSubjects(profile.classLevel);
  const [subject, setSubject] = useState(subjects.includes(lastSubject) ? lastSubject : subjects[0]);
  useEffect(() => {
    if (!subjects.includes(subject)) setSubject(subjects[0]);
  }, [subjects, subject]);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [difficulty, setDifficulty] = useState<string | undefined>(undefined);
  const data = useFetch(
    () => api.questions({ class: profile.classLevel, subject, per: 30 }),
    [profile.classLevel, subject]);
  const items = useMemo(() => (data.data?.items.filter((q) => q.options_en?.length >= 2) ?? [])
    .filter((q) => !difficulty || q.difficulty === difficulty), [data.data, difficulty]);
  const q = items[index % Math.max(items.length, 1)];

  const session = (
    <Glass style={{ padding: 18, gap: 12 }}>
      <Text style={{ fontFamily: FONT_DISPLAY, fontSize: 16, color: t.ink }}>This session</Text>
      <Text style={{ fontFamily: FONT_BODY, fontSize: 14, color: t.muted, lineHeight: 21 }}>
        {answered === 0
          ? 'Answer a question and your score, accuracy and streak start building here and in Progress.'
          : `${score} of ${answered} correct · ${Math.round((score / answered) * 100)}% accuracy`}
      </Text>
      <AnimatedBar progress={answered ? score / answered : 0} />
      <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.faint, lineHeight: 18 }}>
        Class {profile.classLevel} {subject} · {items.length} questions in this set
      </Text>
    </Glass>
  );

  const main = (
    <>
      {data.loading && <Skeleton height={260} />}
      {data.error && <ErrorState message={data.error} onRetry={data.retry} />}
      {!data.loading && !data.error && items.length === 0 && (
        <EmptyState title="No questions for this pick yet"
          body={`There are no Class ${profile.classLevel} ${subject}${difficulty ? ` ${difficulty}` : ''} questions in the bank right now. Try another subject${difficulty ? ' or difficulty' : ''}.`}
          actionLabel={difficulty ? 'Show all difficulties' : 'Revise weak topics'}
          onAction={() => (difficulty ? setDifficulty(undefined) : nav?.push({ name: 'revision' }))} />
      )}
      {q && (
        <>
          <QuestionCard key={`${q.id}-${index}`} q={q}
            onAnswered={(ok) => {
              setAnswered((a) => a + 1);
              if (ok) setScore((s) => s + 1);
              void recordAttempt({
                subject: q.subject, chapter: q.chapter, correct: ok, source: 'practice',
              });
            }} />
          <View style={{ height: 14 }} />
          <PrimaryButton label="Next question" onPress={() => setIndex((i) => i + 1)} />
        </>
      )}
    </>
  );

  return (
    <Screen title="Practice" subtitle={`Class ${profile.classLevel} questions with instant answers.`}
      onRefresh={data.refresh} refreshing={data.refreshing}>
      <View style={[styles.wrapRow, { marginBottom: 10 }]}>
        {subjects.map((s) => (
          <Chip key={s} label={s} active={subject === s}
            onPress={() => { setSubject(s); setLastSubject(s); setIndex(0); }} />
        ))}
      </View>
      <View style={[styles.wrapRow, { marginBottom: 16 }]}>
        <Chip label="All levels" active={!difficulty}
          onPress={() => { setDifficulty(undefined); setIndex(0); }} />
        {['easy', 'medium', 'hard'].map((d) => (
          <Chip key={d} label={d[0].toUpperCase() + d.slice(1)} active={difficulty === d}
            onPress={() => { setDifficulty(d); setIndex(0); }} />
        ))}
      </View>
      {layout.desktop ? (
        <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
          <View style={{ flex: 1.9 }}>{main}</View>
          <View style={{ flex: 1 }}>{session}</View>
        </View>
      ) : (
        <>{answered > 0 && <><View style={{ marginBottom: 14 }}>{session}</View></>}{main}</>
      )}
    </Screen>
  );
}

/* ---------------- Sample papers: table-ish on desktop ---------------- */
export function PapersScreen({ nav }: { nav: Nav }) {
  const { t, profile } = useStore();
  const layout = useLayout();
  const [query, setQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [subject, setSubject] = useState<string | undefined>(undefined);
  const [paperType, setPaperType] = useState<string | undefined>(undefined);
  const [year, setYear] = useState('');
  const [per, setPer] = useState(30);
  const bookmarks = useBookmarks();
  const papers = useFetch(
    () => api.papers({
      class: profile.classLevel, subject, q: submitted || undefined,
      type: paperType, year: year.trim() || undefined, per,
    }),
    [profile.classLevel, subject, submitted, paperType, year, per]);
  const clearFilters = () => {
    setQuery(''); setSubmitted(''); setSubject(undefined);
    setPaperType(undefined); setYear(''); setPer(30);
  };
  const paperSubjects = useSubjects(profile.classLevel);
  const savedUrls = new Set(
    bookmarks.items.filter((b) => b.kind === 'paper').map((b) => b.url));

  return (
    <Screen title="Sample papers" subtitle={`Class ${profile.classLevel} papers, read page by page inside the app.`}
      onBack={nav.pop} onRefresh={papers.refresh} refreshing={papers.refreshing}>
      <View style={layout.desktop ? { flexDirection: 'row', gap: 14, alignItems: 'flex-end' } : undefined}>
        <View style={{ flex: 1 }}>
          <Field label="Search papers" value={query} onChangeText={setQuery}
            placeholder="e.g. mathematics 2025" returnKeyType="search"
            onSubmitEditing={() => setSubmitted(query.trim())} />
        </View>
        <View style={{ minWidth: layout.desktop ? 180 : undefined, marginBottom: layout.desktop ? 14 : 0 }}>
          <PrimaryButton label="Search" onPress={() => setSubmitted(query.trim())} />
        </View>
      </View>
      <View style={[styles.wrapRow, { marginTop: 16 }]}>
        <Chip label="All subjects" active={!subject}
          onPress={() => { setSubject(undefined); setPer(30); }} />
        {paperSubjects.map((s) => (
          <Chip key={s} label={s} active={subject === s}
            onPress={() => { setSubject(s); setPer(30); }} />
        ))}
      </View>
      <View style={[styles.wrapRow, { marginVertical: 12 }]}>
        <Chip label="All types" active={!paperType}
          onPress={() => { setPaperType(undefined); setPer(30); }} />
        {[['Sample paper', 'sample paper'], ['Previous year', 'previous year paper'],
          ['Marking scheme', 'marking scheme'], ['Practice', 'practice paper']].map(([label, value]) => (
          <Chip key={value} label={label} active={paperType === value}
            onPress={() => { setPaperType(value); setPer(30); }} />
        ))}
      </View>
      <Field label="Year (optional)" value={year}
        onChangeText={(v) => { setYear(v.replace(/[^0-9]/g, '').slice(0, 4)); setPer(30); }}
        placeholder="e.g. 2025" keyboardType="number-pad" returnKeyType="search" />
      {papers.loading && <><Skeleton /><Skeleton /><Skeleton /></>}
      {papers.error && <ErrorState message={papers.error} onRetry={papers.retry} />}
      {!papers.loading && !papers.error && (papers.data?.items.length ?? 0) === 0 && (
        <EmptyState title="No papers matched"
          body="Try a shorter search, or clear the subject, type and year filters."
          actionLabel="Clear all filters" onAction={clearFilters} />
      )}
      {!papers.loading && papers.data && papers.data.items.length > 0 && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: t.muted, marginBottom: 12 }}>
          {papers.data.total.toLocaleString('en-IN')} papers found · showing {papers.data.items.length}
        </Text>
      )}
      {layout.desktop && (papers.data?.items.length ?? 0) > 0 && (
        <View style={[styles.paperHead, { borderColor: t.border }]}>
          <Text style={[styles.headCell, { color: t.faint, flex: 3 }]}>PAPER</Text>
          <Text style={[styles.headCell, { color: t.faint, flex: 1.2 }]}>SUBJECT</Text>
          <Text style={[styles.headCell, { color: t.faint, width: 70 }]}>YEAR</Text>
          <Text style={[styles.headCell, { color: t.faint, flex: 1 }]}>TYPE</Text>
          <Text style={[styles.headCell, { color: t.faint, flex: 1.2 }]}>SOURCE</Text>
          <View style={{ width: 88 }} />
        </View>
      )}
      {papers.data?.items.map((p, i) => {
        const saved = savedUrls.has(p.url);
        const open = () => nav.push({
          name: 'reader', title: p.title, url: p.url, kind: 'paper', source: p.source,
          fallback: 'This paper could not be opened inside the app. Its source may be blocking our reader right now — try another copy from the list.',
        });
        const bookmarkBtn = (
          <Press
            onPress={() => {
              void toggleBookmark({
                kind: 'paper', title: p.title, url: p.url,
                subject: p.subject, classLevel: Number(p.class) || profile.classLevel,
              });
            }}
            label={saved ? `Remove bookmark ${p.title}` : `Bookmark ${p.title}`}>
            <View style={styles.iconBtn}>
              {saved
                ? <BookmarkCheck size={21} color={t.mint} />
                : <Bookmark size={21} color={t.faint} />}
            </View>
          </Press>
        );
        return (
          <Rise key={`${p.url}-${i}`} index={i % 8}>
            <Glass style={styles.paperRow}>
              <FileText size={24} color={t.ice} />
              {layout.desktop ? (
                <>
                  <Press onPress={open} label={p.title} grow>
                    <Text numberOfLines={2} style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, lineHeight: 20 }}>
                      {p.title}
                    </Text>
                  </Press>
                  <Text numberOfLines={1} style={[styles.cell, { color: t.muted, flex: 1.2 }]}>{p.subject}</Text>
                  <Text style={[styles.cell, { color: t.muted, width: 70 }]}>{p.year}</Text>
                  <Text numberOfLines={1} style={[styles.cell, { color: t.muted, flex: 1 }]}>{p.type}</Text>
                  <Text numberOfLines={1} style={[styles.cell, { color: t.muted, flex: 1.2 }]}>{p.source}</Text>
                </>
              ) : (
                <Press onPress={open} label={p.title} grow>
                  <View>
                    <Text numberOfLines={2} style={{ fontFamily: FONT_SEMI, fontSize: 14, color: t.ink, lineHeight: 20 }}>
                      {p.title}
                    </Text>
                    <Text style={{ fontFamily: FONT_BODY, fontSize: 12, color: t.muted }}>
                      {[p.subject, p.year, p.type, p.source].filter(Boolean).join(' · ')}
                    </Text>
                  </View>
                </Press>
              )}
              {bookmarkBtn}
              <ChevronRight size={18} color={t.faint} />
            </Glass>
          </Rise>
        );
      })}
      {papers.data && papers.data.total > papers.data.items.length && (
        <PrimaryButton
          label={`Load more (${papers.data.items.length} of ${papers.data.total.toLocaleString('en-IN')})`}
          onPress={() => setPer((n) => Math.min(100, n + 30))} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  filterLabel: { fontFamily: FONT_MED, fontSize: 13, marginBottom: 8, marginTop: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  bookCard: { padding: 14, gap: 8, minHeight: 230 },
  cover: { width: '100%', height: 128, borderRadius: 14 },
  coverLarge: { width: 150, height: 200, borderRadius: 16 },
  coverFallback: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  generatedCover: {
    alignItems: 'center', justifyContent: 'center', borderWidth: 1, gap: 6,
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  saveRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, minHeight: 56,
  },
  paperHead: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingHorizontal: 16, paddingBottom: 8, borderBottomWidth: 1, marginBottom: 10,
  },
  headCell: { fontFamily: FONT_SEMI, fontSize: 11, letterSpacing: 0.8 },
  cell: { fontFamily: FONT_BODY, fontSize: 13 },
  paperRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginBottom: 12 },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
