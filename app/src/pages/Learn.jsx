import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, Button as HeroButton } from "@heroui/react";
import { useSquad } from "../state.jsx";
import { api } from "../lib/api.js";
import { Icon, PageHero, Reveal, SectionTitle, SubjectChip, subjectWorld } from "../components/ui.jsx";

/* Learn (teal world): contents page as colour-coded subject rows,
   chapter cards, library shelf, honest live-class / YouTube empty states. */
export default function Learn() {
  const { lang, cls, subjects, t } = useSquad();
  const [chapters, setChapters] = useState([]);
  const [loadingCh, setLoadingCh] = useState(true);
  const [q, setQ] = useState("");
  const [resources, setResources] = useState([]);
  const [roadmap, setRoadmap] = useState([]);

  useEffect(() => {
    let live = true;
    setLoadingCh(true);
    api(`/api/chapters?class=${cls}${q ? `&q=${encodeURIComponent(q)}` : ""}`)
      .then((d) => { if (live) { setChapters(d); setLoadingCh(false); } })
      .catch(() => { if (live) setLoadingCh(false); });
    return () => { live = false; };
  }, [cls, q]);
  useEffect(() => {
    api("/api/resources").then(setResources).catch(() => {});
    api("/api/roadmap").then((d) => setRoadmap(Array.isArray(d) ? d : d.items || [])).catch(() => {});
  }, []);

  const counts = useMemo(() => {
    const m = {};
    chapters.forEach((c) => { m[c.subject] = (m[c.subject] || 0) + 1; });
    return m;
  }, [chapters]);

  return (
    <>
      <PageHero world="teal" sticker={lang === "hi" ? "विषय-सूची" : "the contents page"}
        title={lang === "hi" ? `${t.classWord} ${cls}, सीखना शुरू` : `Class ${cls}, let's learn`}
        sub={lang === "hi"
          ? "हर CBSE विषय। विषय चुनो, अध्याय खोलो, फिर अभ्यास में खुद को जाँचो।"
          : "Every CBSE subject. Pick a subject, open a chapter, then test yourself in Practice."}>
        <div className="flex flex-wrap gap-3 mt-7">
          <Link to="/practice" className="btn btn-lg btn-pop min-h-14 px-7 bg-marigold text-inkfixed border-inkfixed">{t.practice}</Link>
          <Link to="/mock-test" className="btn btn-lg btn-pop min-h-14 px-7 bg-white text-inkfixed border-inkfixed">{t.mock}</Link>
        </div>
      </PageHero>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
        <SectionTitle no="1" world="teal" note={lang === "hi" ? "रंग से पहचानो" : "know it by colour"}>
          {lang === "hi" ? "तुम्हारे विषय" : "Your subjects"}
        </SectionTitle>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {subjects.map((s, i) => {
            const w = subjectWorld(s);
            return (
              <Reveal key={s} delay={(i % 3) * 80} tilt={i % 2 ? 0.8 : -0.8}>
                <button onClick={() => setQ(s)} aria-pressed={q === s}
                  className="card-pop lift w-full text-left overflow-hidden h-full" style={{ "--tilt": `${i % 2 ? 0.8 : -0.8}deg` }}>
                  <span className="flex items-center justify-between px-5 py-3 border-b-[2.5px] border-inkfixed"
                    style={{ background: w.bg, color: w.fg }}>
                    <span className="tabular font-black text-lg">{String(i + 1).padStart(2, "0")}</span>
                    <Icon name="book" className="size-7" />
                  </span>
                  <span className="block p-5">
                    <span className="block text-2xl font-black" style={{ fontFamily: "var(--font-display)" }}>{s}</span>
                    <span className="tabular block mt-1 font-semibold text-[var(--ink-soft)]">
                      {counts[s] || 0} {lang === "hi" ? "अध्याय नीचे" : "chapters below"}
                    </span>
                  </span>
                </button>
              </Reveal>
            );
          })}
          {subjects.length === 0 && <p className="text-lg font-semibold">{lang === "hi" ? "विषय लोड हो रहे हैं…" : "Loading subjects…"}</p>}
        </div>
      </section>

      <section className="bg-[var(--paper-2)] border-y-[3px] border-[var(--line)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
          <SectionTitle no="2" world="rani" note={lang === "hi" ? "खोजो और खोलो" : "search and open"}>
            {lang === "hi" ? `${t.classWord} ${cls} के अध्याय` : `Class ${cls} chapters`}
          </SectionTitle>
          <div className="flex flex-wrap gap-3 mb-8">
            <input aria-label={lang === "hi" ? "अध्याय खोजें" : "Search chapters"}
              className="input input-bordered min-h-12 border-2 grow min-w-56 text-lg"
              placeholder={lang === "hi" ? "अध्याय या विषय खोजें…" : "Search chapters or topics…"}
              value={q} onChange={(e) => setQ(e.target.value)} />
            {q && (
              <button className="btn btn-outline min-h-12" onClick={() => setQ("")}>
                {lang === "hi" ? "सब दिखाओ" : "Show all"}
              </button>
            )}
          </div>
          {loadingCh ? (
            <div className="grid gap-4 md:grid-cols-2" role="status" aria-label={lang === "hi" ? "लोड हो रहा है" : "Loading"}>
              {[0,1,2,3].map((i) => <div key={i} className="skeleton h-32 w-full border-2 border-inkfixed rounded-2xl" />)}
            </div>
          ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {chapters.map((c, i) => (
              <article key={c.title + i} className="card-pop card-pop-sm p-5 flex gap-4">
                <span className="tabular shrink-0 inline-flex size-12 items-center justify-center rounded-xl border-[2.5px] border-inkfixed font-black text-lg"
                  style={{ background: subjectWorld(c.subject).bg, color: subjectWorld(c.subject).fg }}>
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="min-w-0">
                  <h3 className="text-xl">{c.title}</h3>
                  <p className="mt-1"><SubjectChip subject={c.subject} /></p>
                  <p className="mt-2 font-medium text-[var(--ink-soft)]">{(c.topics || []).join(", ")}</p>
                </div>
              </article>
            ))}
            {!loadingCh && chapters.length === 0 && (
              <p className="card-pop p-8 text-lg md:col-span-2">
                {lang === "hi" ? "कोई अध्याय नहीं मिला। खोज बदलकर देखो।" : "No chapter matches that search. Try another word."}
              </p>
            )}
          </div>)}
        </div>
      </section>

      {roadmap.length > 0 && (
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
          <SectionTitle no="3" world="indigo">{lang === "hi" ? "आगे का रास्ता" : "The road ahead"}</SectionTitle>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {roadmap.map((r, i) => (
              <li key={i} className="card-pop card-pop-sm p-5">
                <p className="tabular font-black text-[var(--rani)]">{lang === "hi" ? "कदम" : "Step"} {i + 1}</p>
                <h3 className="text-xl mt-1">{r.title || r.name || String(r)}</h3>
                {(r.note || r.description) && <p className="mt-1 font-medium text-[var(--ink-soft)]">{r.note || r.description}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
        <SectionTitle no={roadmap.length ? "4" : "3"} world="marigold" note={lang === "hi" ? "पुस्तकालय" : "the library shelf"}>
          {lang === "hi" ? "पढ़ने की सामग्री" : "Reading material"}
        </SectionTitle>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {resources.map((r) => (
            <Card key={r.title} className="w-full border-[2.5px] border-[var(--line)] shadow-[5px_5px_0_var(--shadow-ink)] rounded-2xl">
              <Card.Header>
                <Card.Title className="text-xl font-black">{r.title}</Card.Title>
                <Card.Description className="font-semibold">{r.type} · {r.subject} · {r.language}</Card.Description>
              </Card.Header>
              <Card.Content><p className="font-medium">{r.note}</p></Card.Content>
              <Card.Footer>
                <HeroButton variant="tertiary" size="sm" isDisabled>
                  {lang === "hi" ? "फ़ाइल अभी प्रकाशित नहीं" : "File not published yet"}
                </HeroButton>
              </Card.Footer>
            </Card>
          ))}
        </div>
        <div className="grid gap-5 md:grid-cols-2 mt-10">
          <div className="rounded-2xl border-[3px] border-dashed border-[var(--line)] p-7">
            <h3 className="text-2xl uppercase">{lang === "hi" ? "लाइव कक्षाएँ" : "Live classes"}</h3>
            <p className="mt-2 font-medium text-[var(--ink-soft)]">
              {lang === "hi"
                ? "समय-सारणी अभी तय नहीं है। कोई तारीख़ नहीं गढ़ी जाएगी: जब तय होगा, यहीं दिखेगा।"
                : "No timetable yet, and no invented dates. When Abhishek Sir fixes the schedule, it appears here."}
            </p>
          </div>
          <div className="rounded-2xl border-[3px] border-dashed border-[var(--line)] p-7">
            <h3 className="text-2xl uppercase">YouTube</h3>
            <p className="mt-2 font-medium text-[var(--ink-soft)]">
              {lang === "hi"
                ? "चैनल जुड़ते ही वीडियो यहीं आएँगे। अभी कोई वीडियो नहीं है।"
                : "Videos arrive when the channel is connected. There are none to show yet."}
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
