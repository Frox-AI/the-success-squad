import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useSquad } from "../state.jsx";
import { api } from "../lib/api.js";
import { CLASS_WORLDS, Counter, Icon, Reveal, SectionTitle, SquadMascot, WORLDS } from "../components/ui.jsx";

/* Home: hero colour block + class colour-world picker + entry cards + stats.
   Everything else lives on its own page now. */

const ENTRIES = [
  ["/learn", "learn", "teal", "book", -1, "Chapters for your class, subject by subject.", "आपकी कक्षा के अध्याय, विषय-दर-विषय।"],
  ["/practice", "practice", "rani", "pencil", 1, "Real questions. Answer, check, understand why.", "असली प्रश्न। उत्तर दो, जाँचो, कारण समझो।"],
  ["/mock-test", "mock", "chilli", "clock", -1, "10 questions, 10 minutes. Exam-hall practice.", "10 प्रश्न, 10 मिनट। परीक्षा जैसा अभ्यास।"],
  ["/papers", "papers", "indigo", "file", 1, "CBSE sample and previous-year papers, read inside the site.", "CBSE सैंपल और पुराने पेपर, साइट के अंदर ही पढ़ें।"],
  ["/games", "games", "leaf", "game", -1, "Speed Maths and Word Builder. Two minutes, full focus.", "स्पीड मैथ्स और वर्ड बिल्डर। दो मिनट, पूरा ध्यान।"],
  ["/tutor", "tutor", "marigold", "chat", 1, "Step-by-step help on prepared topics. Demo, honestly labelled.", "तैयार विषयों पर चरण-दर-चरण मदद। डेमो, साफ़ लिखा है।"],
  ["/doubts", "doubts", "rani", "help", -1, "Stuck somewhere? Write it down. Abhishek Sir reviews it.", "कहीं अटके हो? लिखकर भेजो। अभिषेक सर देखेंगे।"],
  ["/teacher", "teacher", "ink", "trophy", 1, "The teacher's register: live counts from the server.", "शिक्षक रजिस्टर: सर्वर से सीधे आँकड़े।"],
];

const SLIDES = [
  ["One squad, every subject", "Classes 1 to 10. Every CBSE subject, in Hindi and English. Free: no subscriptions, no locked chapters.", "teal"],
  ["Learn, then prove it", "Read the chapter, answer real questions, sit a timed mock test. Your class colour follows you everywhere.", "rani"],
  ["Ask without fear", "Stuck at 9 pm? Send the doubt. Abhishek Sir reviews it. The AI tutor demo helps you start, honestly labelled.", "leaf"],
  ["Papers from the source", "Sample and previous-year papers open inside this site, with their source named on every paper.", "indigo"],
];

function Slides({ lang }) {
  const [i, setI] = useState(0);
  const go = (d) => setI((v) => (v + d + SLIDES.length) % SLIDES.length);
  const w = WORLDS[SLIDES[i][2]];
  return (
    <div>
      {/* Slide body: normal flow, min-height reserved. Controls sit BELOW it. */}
      <div tabIndex={0} aria-label="Academy introduction slides"
        onKeyDown={(e) => { if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); }}
        className="rounded-2xl border-[3px] border-inkfixed shadow-[8px_8px_0_var(--shadow-ink)] px-6 py-10 sm:px-12 min-h-72 flex flex-col justify-center dots-light"
        style={{ background: w.bg, color: w.fg }}>
        <p className="tabular font-black text-lg">{i + 1} / {SLIDES.length}</p>
        <h3 className="text-4xl sm:text-6xl uppercase mt-2">{SLIDES[i][0]}</h3>
        <p className="mt-4 max-w-xl text-lg font-medium">{SLIDES[i][1]}</p>
      </div>
      <div className="flex items-center gap-3 mt-5">
        <button className="btn btn-primary btn-pop min-h-11" onClick={() => go(-1)} aria-label="Previous slide">Prev</button>
        <div className="flex gap-2" aria-hidden="true">
          {SLIDES.map((_, d) => (
            <span key={d} className="size-3.5 rounded-full border-2 border-[var(--line)]"
              style={{ background: d === i ? "var(--rani-bright)" : "transparent" }} />
          ))}
        </div>
        <button className="btn btn-primary btn-pop min-h-11" onClick={() => go(1)} aria-label="Next slide">Next</button>
        <span className="sticker text-base ml-auto hidden sm:inline-block" style={{ background: "var(--paper-white)", color: "var(--ink-fixed)" }}>
          {lang === "hi" ? "तीर कुंजियाँ भी चलेंगी" : "arrow keys work too"}
        </span>
      </div>
    </div>
  );
}

function Journey({ lang }) {
  const steps = [
    ["1", "marigold", lang === "hi" ? "कक्षा चुनो" : "Pick your class", lang === "hi" ? "तुम्हारा रंग, तुम्हारी पहचान।" : "Your colour, your place in the squad."],
    ["2", "teal", lang === "hi" ? "अध्याय पढ़ो" : "Read the chapter", lang === "hi" ? "विषय-सूची से अध्याय खोलो।" : "Open a chapter from the contents page."],
    ["3", "rani", lang === "hi" ? "प्रश्न हल करो" : "Answer the questions", lang === "hi" ? "हर उत्तर के साथ कारण भी।" : "Every answer comes with its reason."],
    ["4", "chilli", lang === "hi" ? "मॉक टेस्ट दो" : "Sit the mock test", lang === "hi" ? "समय के साथ, असली पेपर जैसा।" : "Timed, like the real paper. Then revise the red ones."],
  ];
  return (
    <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map(([no, world, title, body], i) => {
        const w = WORLDS[world];
        return (
          <Reveal as="li" key={no} delay={i * 90} tilt={i % 2 ? 1 : -1}>
            <div className="card-pop lift h-full p-6" style={{ "--tilt": `${i % 2 ? 1 : -1}deg` }}>
              <span className="tabular inline-flex size-14 items-center justify-center rounded-full border-[3px] border-inkfixed text-2xl font-black"
                style={{ background: w.bg, color: w.fg }}>{no}</span>
              <h3 className="text-2xl uppercase mt-4">{title}</h3>
              <p className="mt-2 text-[var(--ink-soft)] font-medium">{body}</p>
              {i < steps.length - 1 && (
                <p className="mt-4 font-black text-[var(--rani)]" aria-hidden="true">
                  {lang === "hi" ? "फिर अगला कदम" : "then the next step"}
                </p>
              )}
            </div>
          </Reveal>
        );
      })}
    </ol>
  );
}

export default function Home() {
  const { lang, cls, setCls, t } = useSquad();
  const [stats, setStats] = useState(null);
  useEffect(() => { api("/api/stats").then(setStats).catch(() => {}); }, []);

  const ticker = lang === "hi"
    ? ["मुफ़्त पढ़ाई", "कक्षा 1 से 10", "हिंदी + English", "कोई शुल्क नहीं", "CBSE सैंपल पेपर", "मॉक टेस्ट", "संदेह केंद्र"]
    : ["Free learning", "Classes 1 to 10", "Hindi + English", "No fees, ever", "CBSE sample papers", "Mock tests", "Doubt centre"];

  return (
    <>
      {/* HERO: marigold block, giant type, the squad */}
      <div className="bg-marigold text-inkfixed border-b-[3px] border-inkfixed dots">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-10 grid lg:grid-cols-[1.15fr_1fr] gap-10 items-center">
          <div>
            <p><span className="sticker text-lg" style={{ background: "var(--rani)", color: "var(--paper-white)" }}>{t.tag}</span></p>
            <h1 className="uppercase mt-6 text-[3.4rem] leading-[0.95] sm:text-8xl">
              {t.heroA}<br />
              <span className="outline-ink">{t.heroB}</span>
            </h1>
            <p className="mt-5 text-lg sm:text-xl font-semibold max-w-xl">{t.heroSub}</p>
            <div className="flex flex-wrap gap-3 mt-7">
              <Link to="/learn" className="btn btn-lg btn-pop min-h-14 px-7 text-lg bg-inkfixed text-white border-inkfixed">{t.start}</Link>
              <Link to="/papers" className="btn btn-lg btn-pop min-h-14 px-7 text-lg bg-white text-inkfixed border-inkfixed">{t.papers}</Link>
            </div>
            {stats && (
              <div className="flex flex-wrap gap-x-8 gap-y-3 mt-8">
                <p><span className="block text-3xl font-black"><Counter value={stats.questions} /></span>
                  <span className="font-bold">{t.questions}</span></p>
                <p><span className="block text-3xl font-black"><Counter value={stats.papers} /></span>
                  <span className="font-bold">{t.papersIndexed}</span></p>
                <p><span className="block text-3xl font-black">₹0</span>
                  <span className="font-bold">{t.forever}</span></p>
              </div>
            )}
          </div>
          <div className="card-pop tape p-4 sm:p-6" style={{ transform: "rotate(1.5deg)" }}>
            <SquadMascot className="w-full h-auto" />
            <p className="text-center mt-2">
              <span className="sticker sticker-r" style={{ background: "var(--teal)", color: "var(--paper-white)" }}>
                {lang === "hi" ? "यही है तुम्हारी स्क्वॉड" : "this is your squad"}
              </span>
            </p>
          </div>
        </div>
      </div>

      {/* Ticker */}
      <div className="ticker-wrap bg-inkfixed text-white overflow-hidden py-3 border-b-[3px] border-inkfixed" aria-hidden="true">
        <div className="ticker-track font-black uppercase text-lg">
          {[...ticker, ...ticker].map((s, i) => (
            <span key={i} className="flex items-center gap-10">{s}<span className="text-marigold">★</span></span>
          ))}
        </div>
      </div>

      {/* CLASS COLOUR WORLDS */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
        <SectionTitle no="1" world="rani" note={lang === "hi" ? "एक टैप, सब तय" : "one tap decides it all"}>
          {t.pickClass}
        </SectionTitle>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4" role="group" aria-label={t.pickClass}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
            const w = WORLDS[CLASS_WORLDS[n - 1]];
            const active = cls === n;
            return (
              <button key={n} aria-pressed={active} onClick={() => setCls(n)}
                className="class-tile rounded-2xl border-[3px] border-inkfixed min-h-32 p-4 text-left shadow-[5px_5px_0_var(--shadow-ink)]"
                style={{ background: w.bg, color: w.fg, transform: `rotate(${n % 2 ? -1 : 1}deg)` }}>
                <span className="block font-bold">{t.classWord}</span>
                <span className="tabular block text-6xl font-black leading-none mt-1" style={{ fontFamily: "var(--font-display)" }}>{n}</span>
                <span className="block mt-2 font-bold">{active ? (lang === "hi" ? "तुम यहाँ हो ✓" : "you are here ✓") : (lang === "hi" ? "चुनो" : "pick me")}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-6 text-lg font-semibold">
          {lang === "hi"
            ? `${t.classWord} ${cls} चुनी गई: सीखें, अभ्यास और पेपर अब इसी कक्षा के हैं।`
            : `Class ${cls} picked: Learn, Practice and Papers now follow it.`}
        </p>
      </section>

      {/* ENTRY CARDS */}
      <section className="bg-[var(--paper-2)] border-y-[3px] border-[var(--line)]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
          <SectionTitle no="2" world="teal" note={lang === "hi" ? "हर पेज, अपना रंग" : "every page, its own colour"}>
            {lang === "hi" ? "कहाँ से शुरू करें?" : "Where to start?"}
          </SectionTitle>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {ENTRIES.map(([path, key, world, icon, tilt, en, hi], i) => {
              const w = WORLDS[world];
              return (
                <Reveal key={path} delay={(i % 4) * 80} tilt={tilt}>
                  <Link to={path} className="card-pop lift block h-full overflow-hidden" style={{ "--tilt": `${tilt}deg` }}>
                    <span className="flex items-center justify-between px-5 py-4 border-b-[2.5px] border-inkfixed"
                      style={{ background: w.bg, color: w.fg }}>
                      <Icon name={icon} className="size-9" />
                      <span className="tabular font-black text-xl">{String(i + 1).padStart(2, "0")}</span>
                    </span>
                    <span className="block p-5">
                      <span className="block text-2xl font-black uppercase" style={{ fontFamily: "var(--font-display)" }}>{t[key]}</span>
                      <span className="block mt-2 font-medium text-[var(--ink-soft)]">{lang === "hi" ? hi : en}</span>
                      <span className="block mt-4 font-black" style={{ color: w.bg === "var(--marigold)" ? "var(--rani)" : w.bg }}>
                        {lang === "hi" ? "खोलो" : "Open it"}
                      </span>
                    </span>
                  </Link>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* JOURNEY + SLIDES */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16">
        <SectionTitle no="3" world="leaf" note={lang === "hi" ? "चार कदम" : "four steps"}>
          {lang === "hi" ? "ऐसे चलती है पढ़ाई" : "How the squad learns"}
        </SectionTitle>
        <Journey lang={lang} />
        <div className="mt-14">
          <Slides lang={lang} />
        </div>
      </section>
    </>
  );
}
