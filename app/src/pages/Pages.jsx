import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useSquad } from "../state.jsx";
import { PageHero, Reveal } from "../components/ui.jsx";
import { QuestionBank, MockTest } from "../components/Practice.jsx";
import Papers from "../components/Papers.jsx";
import Teacher from "../components/Teacher.jsx";
import { SpeedMaths, WordBuilder, TutorPanel, DoubtForm } from "../components/GamesTutor.jsx";

/* One colour world per page. Each page: hero block, then the real tool. */

export function PracticePage() {
  const { lang, cls, subjects, t } = useSquad();
  return (
    <>
      <PageHero world="rani" sticker={lang === "hi" ? "पहले सोचो, फिर जाँचो" : "think first, then check"}
        title={`${t.practice}: ${t.classWord} ${cls}`}
        sub={lang === "hi"
          ? "विषय और स्तर चुनो। कुछ प्रश्न CBSE सैंपल पेपरों से भी हैं, स्रोत के नाम के साथ।"
          : "Pick a subject and level. Some questions come from CBSE sample papers, with the source named."} />
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
        <QuestionBank cls={cls} subjects={subjects} lang={lang} />
      </section>
    </>
  );
}

export function MockPage() {
  const { lang, cls, t } = useSquad();
  return (
    <>
      <PageHero world="chilli" sticker={lang === "hi" ? "10 प्रश्न, 10 मिनट" : "10 questions, 10 minutes"}
        title={`${t.mock}: ${t.classWord} ${cls}`}
        sub={lang === "hi"
          ? "परीक्षा हॉल जैसा अभ्यास, बिना दबाव के। अंत में हर उत्तर का कारण मिलेगा।"
          : "Exam-hall practice, no pressure. At the end, every answer comes with its reason."} />
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
        <MockTest cls={cls} lang={lang} />
      </section>
    </>
  );
}

export function PapersPage() {
  const { lang, cls, t } = useSquad();
  return (
    <>
      <PageHero world="indigo" sticker={lang === "hi" ? "यहीं पढ़ें, बाहर नहीं" : "read it here, not elsewhere"}
        title={t.papers}
        sub={lang === "hi"
          ? "हर पेपर The Success Squad के अंदर ही खुलता है। स्रोत का नाम हर पेपर के साथ लिखा है।"
          : "Every paper opens inside The Success Squad. The source is named on every paper."} />
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
        <Papers lang={lang} defaultClass={cls} />
      </section>
    </>
  );
}

/* In-site paper viewer. The paper streams through our own server:
   GET /api/papers/view?url=<encoded index URL> (PDF or reader HTML),
   download via &download=1. No redirect, no original-site link.
   If loading fails, an honest error with retry is the only fallback. */
export function PaperViewerPage() {
  const { lang, t } = useSquad();
  const [params] = useSearchParams();
  const url = params.get("url") || "";
  const title = params.get("title") || (lang === "hi" ? "सैंपल पेपर" : "Sample paper");
  const source = params.get("source") || "";
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [frameReady, setFrameReady] = useState(false);
  const [frameSrc, setFrameSrc] = useState("");
  const retried = useRef(false);

  // Blank-frame fix: assign src only after mount (and after every retry),
  // so the browser cannot race the iframe against React's first paint.
  useEffect(() => {
    setFrameReady(false);
    setFrameSrc("");
    const t = setTimeout(() => setFrameSrc(`/api/papers/view?url=${encodeURIComponent(url)}`), 30);
    return () => clearTimeout(t);
  }, [url, attempt]);

  // If the load event never fires, remount once automatically.
  useEffect(() => {
    if (!frameSrc || frameReady) return;
    const t = setTimeout(() => {
      if (!retried.current) { retried.current = true; setAttempt((a) => a + 1); }
    }, 15000);
    return () => clearTimeout(t);
  }, [frameSrc, frameReady]);

  const viewSrc = `/api/papers/view?url=${encodeURIComponent(url)}`;
  const downloadSrc = `${viewSrc}&download=1`;

  return (
    <>
      <div className="bg-indigo text-white border-b-[3px] border-inkfixed">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-10 pb-8">
          <p>
            <span className="sticker" style={{ background: "var(--marigold)", color: "var(--ink-fixed)" }}>
              {lang === "hi" ? "The Success Squad के अंदर" : "inside The Success Squad"}
            </span>
          </p>
          <h1 className="text-3xl sm:text-5xl mt-5 max-w-4xl">{title}</h1>
          {source && (
            <p className="mt-3 font-semibold">
              {lang === "hi" ? "स्रोत" : "Source"}: {source}
            </p>
          )}
          <div className="flex flex-wrap gap-3 mt-6">
            <Link to="/papers" className="btn btn-pop min-h-12 px-6 bg-white text-inkfixed border-inkfixed">
              {lang === "hi" ? "सभी पेपर" : `All ${t.papers.toLowerCase()}`}
            </Link>
            {url && (
              <a href={downloadSrc} className="btn btn-pop min-h-12 px-6 bg-marigold text-inkfixed border-inkfixed">
                {lang === "hi" ? "पेपर डाउनलोड करें" : "Download this paper"}
              </a>
            )}
          </div>
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-10">
        {!url ? (
          <div className="card-pop p-8" role="alert">
            <h2 className="text-3xl uppercase">{lang === "hi" ? "पेपर नहीं मिला" : "No paper selected"}</h2>
            <p className="mt-3 font-medium">
              {lang === "hi" ? "पेपर सूची से कोई पेपर चुनो, वह यहीं खुलेगा।" : "Pick a paper from the list and it opens right here."}
            </p>
            <Link to="/papers" className="btn btn-primary btn-pop min-h-12 mt-5">{t.papers}</Link>
          </div>
        ) : failed ? (
          <div className="card-pop p-8" role="alert">
            <h2 className="text-3xl uppercase">{lang === "hi" ? "पेपर लोड नहीं हुआ" : "This paper did not load"}</h2>
            <p className="mt-3 font-medium">
              {lang === "hi"
                ? "हमारे सर्वर से पेपर नहीं आ पाया। फिर से कोशिश करो, या सूची से दूसरा पेपर चुनो।"
                : "Our server could not fetch this paper just now. Try again, or pick another paper from the list."}
            </p>
            <div className="flex flex-wrap gap-3 mt-5">
              <button className="btn btn-primary btn-pop min-h-12"
                onClick={() => { setFailed(false); setAttempt((a) => a + 1); }}>
                {lang === "hi" ? "फिर कोशिश करो" : "Try again"}
              </button>
              <Link to="/papers" className="btn btn-outline min-h-12">{t.papers}</Link>
            </div>
          </div>
        ) : (
          <>
            <div className="card-pop overflow-hidden relative">
              {!frameReady && (
                <div className="absolute inset-0 z-10 grid place-items-center bg-white" role="status"
                  aria-label={lang === "hi" ? "पेपर लोड हो रहा है" : "Loading paper"}>
                  <div className="text-center">
                    <span className="loading loading-spinner loading-lg text-[var(--indigo)]" />
                    <p className="mt-3 font-bold text-inkfixed">{lang === "hi" ? "पेपर खुल रहा है…" : "Opening your paper…"}</p>
                  </div>
                </div>
              )}
              <iframe key={`${url}-${attempt}`} src={frameSrc || undefined} title={title}
                className="block w-full bg-white" style={{ height: "78vh", minHeight: 480 }}
                onLoad={() => { if (frameSrc) setFrameReady(true); }}
                onError={() => setFailed(true)} />
            </div>
            <div className="flex flex-wrap items-center gap-3 mt-5">
              <p className="font-semibold">
                {lang === "hi" ? "पेपर नहीं दिख रहा?" : "Paper not showing?"}
              </p>
              <button className="btn btn-outline min-h-11"
                onClick={() => setAttempt((a) => a + 1)}>
                {lang === "hi" ? "फिर से लोड करो" : "Reload the paper"}
              </button>
              <a href={downloadSrc} className="btn btn-secondary btn-pop min-h-11">
                {lang === "hi" ? "डाउनलोड करो" : "Download instead"}
              </a>
              {source && <p className="text-sm font-semibold text-[var(--ink-soft)]">
                {lang === "hi" ? "स्रोत" : "Source"}: {source}
              </p>}
            </div>
          </>
        )}
      </section>
    </>
  );
}

export function GamesPage() {
  const { lang, t } = useSquad();
  return (
    <>
      <PageHero world="leaf" sticker={lang === "hi" ? "दो मिनट, पूरा ध्यान" : "two minutes, full focus"}
        title={t.games}
        sub={lang === "hi" ? "छोटे खेल, तेज़ दिमाग़। स्कोर तुम्हारा, मज़ा सबका।" : "Small games, sharp brain. Your score, everyone's fun."} />
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14 grid gap-8 md:grid-cols-2 items-start">
        <Reveal tilt={-0.8}><SpeedMaths lang={lang} /></Reveal>
        <Reveal tilt={0.8} delay={90}><WordBuilder lang={lang} /></Reveal>
      </section>
    </>
  );
}

export function TutorPage() {
  const { lang, t } = useSquad();
  return (
    <>
      <PageHero world="ink" sticker={lang === "hi" ? "डेमो, साफ़ लिखा है" : "demo, honestly labelled"}
        title={t.tutor}
        sub={lang === "hi"
          ? "तैयार विषयों पर चरण-दर-चरण उत्तर। असली AI API अभी जुड़ा नहीं है।"
          : "Step-by-step answers on prepared topics. No AI API is connected yet."} />
      <section className="mx-auto max-w-4xl px-4 sm:px-6 py-14">
        <TutorPanel lang={lang} />
      </section>
    </>
  );
}

export function DoubtsPage() {
  const { lang, cls, subjects, t } = useSquad();
  return (
    <>
      <PageHero world="rani" sticker={lang === "hi" ? "बिना डर पूछो" : "ask without fear"}
        title={t.doubts}
        sub={lang === "hi"
          ? "जहाँ अटके हो, वहीं से लिखो। अभिषेक सर समीक्षा के बाद उत्तर देंगे।"
          : "Write exactly where you got stuck. Abhishek Sir answers after review."} />
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
        <DoubtForm cls={cls} subjects={subjects} lang={lang} />
      </section>
    </>
  );
}

export function TeacherPage() {
  const { lang, t } = useSquad();
  return (
    <>
      <PageHero world="night" sticker={lang === "hi" ? "सर्वर से सीधे आँकड़े" : "counts from the server"}
        title={lang === "hi" ? "शिक्षक रजिस्टर" : "Teacher's register"}
        sub={lang === "hi"
          ? "विषयवार प्रश्न और प्रतीक्षित संदेह। यह झलक है: असली डैशबोर्ड लॉगिन के बाद।"
          : "Questions by subject and doubts waiting. A preview: the real dashboard needs teacher login."} />
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14">
        <div className="card-pop p-4 sm:p-6">
          <Teacher lang={lang} />
        </div>
      </section>
    </>
  );
}

export function NotFoundPage() {
  const { lang } = useSquad();
  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-6 py-20 text-center">
      <p><span className="sticker text-lg" style={{ background: "var(--chilli)", color: "var(--paper-white)" }}>404</span></p>
      <h1 className="text-5xl sm:text-7xl uppercase mt-6">
        {lang === "hi" ? "यह पेज किताब में नहीं है" : "Not in this book"}
      </h1>
      <p className="mt-4 text-lg font-semibold">
        {lang === "hi" ? "कोई बात नहीं। होम से फिर शुरू करो।" : "No problem. Start again from home."}
      </p>
      <Link to="/" className="btn btn-primary btn-pop btn-lg min-h-14 mt-8">
        {lang === "hi" ? "होम जाओ" : "Go home"}
      </Link>
    </section>
  );
}
