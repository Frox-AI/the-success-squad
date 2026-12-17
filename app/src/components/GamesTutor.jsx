import { useEffect, useRef, useState } from "react";
import { Card, Button as HeroButton } from "@heroui/react";
import { api, post } from "../lib/api.js";
import * as AlignLabel from "./alignui/label.tsx";
import * as AlignInput from "./alignui/input.tsx";
import * as AlignTextarea from "./alignui/textarea.tsx";
import * as AlignSelect from "./alignui/select.tsx";

/* Games (honest card form), HeroUI tutor panel, AlignUI doubt form. */

export function SpeedMaths({ lang }) {
  const [state, setState] = useState("idle");
  const [q, setQ] = useState(null);
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(60);
  const [level, setLevel] = useState(1);
  const timer = useRef(null);

  const make = (lv) => {
    const max = [10, 25, 60][lv - 1];
    const a = 2 + Math.floor(Math.random() * max);
    const b = 2 + Math.floor(Math.random() * max);
    const op = ["+", "-", "×"][Math.floor(Math.random() * (lv === 1 ? 2 : 3))];
    const ans = op === "+" ? a + b : op === "-" ? a - b : a * b;
    const opts = [...new Set([ans, ans + 1, ans - 2, ans + 10])].sort(() => Math.random() - 0.5);
    return { text: `${a} ${op} ${b} = ?`, ans, opts };
  };
  const start = () => { setScore(0); setLeft(60); setQ(make(level)); setState("run"); };
  useEffect(() => {
    if (state !== "run") return;
    timer.current = setInterval(() => setLeft((s) => { if (s <= 1) { clearInterval(timer.current); setState("done"); return 0; } return s - 1; }), 1000);
    return () => clearInterval(timer.current);
  }, [state]);

  return (
    <div className="card-pop p-6 sm:p-8 h-full">
      <h3 className="text-3xl uppercase mb-1">Speed Maths</h3>
      <p className="text-[var(--ink-soft)] mb-4">{lang === "hi" ? "60 सेकंड। कितने सही?" : "60 seconds. How many can you get right?"}</p>
      {state === "idle" && (
        <div className="flex gap-2 flex-wrap">
          {[1, 2, 3].map((l) => <button key={l} aria-pressed={level === l} className={`btn min-h-11 ${level === l ? "btn-primary" : "btn-outline"}`} onClick={() => setLevel(l)}>Level {l}</button>)}
          <button className="btn btn-secondary min-h-11" onClick={start}>Start</button>
        </div>
      )}
      {state === "run" && q && (
        <div>
          <p className="tabular font-bold">{left}s, Score {score}</p>
          <p className="font-display text-4xl my-4 tabular" style={{ fontFamily: "var(--font-display)" }}>{q.text}</p>
          <div className="grid grid-cols-2 gap-2">
            {q.opts.map((o) => <button key={o} className="btn btn-outline btn-lg min-h-12 tabular" onClick={() => { if (o === q.ans) setScore(score + 1); setQ(make(level)); }}>{o}</button>)}
          </div>
        </div>
      )}
      {state === "done" && (
        <div><p className="text-xl mb-3">Score: <strong className="tabular">{score}</strong></p>
        <button className="btn btn-secondary min-h-11" onClick={start}>Play again</button></div>
      )}
    </div>
  );
}

const FALLBACK_WORDS = [
  { meaning: "Not afraid; ready to face difficulty", options: ["brave", "tired", "quiet", "hungry"], word: "brave" },
  { meaning: "Very old; from a long time ago", options: ["modern", "ancient", "tiny", "rapid"], word: "ancient" },
  { meaning: "To watch something carefully", options: ["ignore", "observe", "forget", "push"], word: "observe" },
  { meaning: "Travel from one place to another", options: ["journey", "meal", "window", "pencil"], word: "journey" },
];

export function WordBuilder({ lang }) {
  const [words, setWords] = useState([]);
  const [loadingWords, setLoadingWords] = useState(true);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [picked, setPicked] = useState(null);
  useEffect(() => {
    let live = true;
    api("/api/words")
      .then((d) => { if (live) { setWords(Array.isArray(d) && d.length ? d : FALLBACK_WORDS); setLoadingWords(false); } })
      .catch(() => { if (live) { setWords(FALLBACK_WORDS); setLoadingWords(false); } });
    return () => { live = false; };
  }, []);
  if (loadingWords || !words.length) {
    return (
      <div className="card-pop p-6 sm:p-8 h-full" role="status" aria-label={lang === "hi" ? "लोड हो रहा है" : "Loading"}>
        <h3 className="text-3xl uppercase mb-1">Word Builder</h3>
        <p className="text-[var(--ink-soft)] mb-4">{lang === "hi" ? "अर्थ पढ़ो, सही शब्द चुनो।" : "Read the meaning. Pick the word."}</p>
        <div className="skeleton h-10 w-3/4 border-2 border-inkfixed rounded-xl mb-3" />
        <div className="grid grid-cols-2 gap-2">
          {[0,1,2,3].map((k) => <div key={k} className="skeleton h-11 w-full border-2 border-inkfixed rounded-xl" />)}
        </div>
      </div>
    );
  }
  const w = words[i % words.length];
  const done = i >= words.length;
  return (
    <div className="card-pop p-6 sm:p-8 h-full">
      <h3 className="text-3xl uppercase mb-1">Word Builder</h3>
      <p className="text-[var(--ink-soft)] mb-4">{lang === "hi" ? "अर्थ पढ़ो, सही शब्द चुनो।" : "Read the meaning. Pick the word."}</p>
      {done ? (
        <div><p className="text-xl mb-3">Score: <strong className="tabular">{score} / {words.length}</strong></p>
        <button className="btn btn-secondary min-h-11" onClick={() => { setI(0); setScore(0); setPicked(null); }}>Play again</button></div>
      ) : (
        <div>
          <p className="tabular text-sm">{i + 1} / {words.length}, Score {score}</p>
          <p className="text-xl font-medium my-3">“{w.meaning}”</p>
          <div className="grid grid-cols-2 gap-2">
            {w.options.map((o) => (
              <button key={o} disabled={picked !== null}
                className={`btn min-h-11 ${picked === null ? "btn-outline" : o === w.word ? "btn-success" : picked === o ? "btn-error" : "btn-outline"}`}
                onClick={() => { setPicked(o); if (o === w.word) setScore(score + 1); }}>{o}</button>
            ))}
          </div>
          {picked !== null && <button className="btn btn-primary min-h-11 mt-4" onClick={() => { setI(i + 1); setPicked(null); }}>Next word</button>}
        </div>
      )}
    </div>
  );
}

export function TutorPanel({ lang }) {
  const [ask, setAsk] = useState("");
  const [reply, setReply] = useState(null);
  const [busy, setBusy] = useState(false);
  const send = async (text) => {
    setBusy(true);
    try { setReply(await post("/api/tutor", { question: text || ask, lang })); }
    catch { setReply({ steps: ["Server not reachable. Start it with npm start."] }); }
    setBusy(false);
  };
  return (
    <Card className="w-full border-[2.5px] border-[var(--line)] shadow-[6px_6px_0_var(--shadow-ink)] rounded-2xl">
      <Card.Header>
        <Card.Title>{lang === "hi" ? "AI ट्यूटर: डेमो" : "AI Tutor: demo"}</Card.Title>
        <Card.Description>
          {lang === "hi"
            ? "यह डेमो है: तैयार विषयों पर चरण-दर-चरण उत्तर। असली AI API अभी जुड़ा नहीं है, और यह अभिषेक सर नहीं है।"
            : "A demo: step-by-step answers on prepared topics. No AI API is connected yet, and this is not Abhishek Sir."}
        </Card.Description>
      </Card.Header>
      <Card.Content>
        <div className="flex flex-wrap gap-2 mb-4">
          {["Fractions", "Photosynthesis", "English tenses", "Percentages"].map((t) => (
            <HeroButton key={t} variant="secondary" size="sm" onPress={() => send(t)}>{t}</HeroButton>
          ))}
        </div>
        <div className="flex gap-2 flex-wrap">
          <input aria-label="Ask the tutor" className="input input-bordered min-h-11 grow min-w-52"
            placeholder={lang === "hi" ? "विषय लिखें, जैसे भिन्न…" : "Type a topic, e.g. fractions…"}
            value={ask} onChange={(e) => setAsk(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()} />
          <HeroButton variant="primary" onPress={() => send()} isDisabled={busy}>
            {busy ? "…" : lang === "hi" ? "पूछें" : "Ask"}
          </HeroButton>
        </div>
        {reply && (
          <ol className="mt-5 space-y-2 list-none">
            {reply.steps.map((s, i) => (
              <li key={i} className="flex gap-3"><span className="tabular font-black text-[var(--rani)]">{i + 1}.</span><span>{s}</span></li>
            ))}
          </ol>
        )}
      </Card.Content>
      <Card.Footer>
        <span className="text-sm text-[var(--ink-soft)]">{lang === "hi" ? "उत्तर जाँचें: अभ्यास अनुभाग में उसी विषय के प्रश्न हैं।" : "Check yourself: the Practice section has questions on these topics."}</span>
      </Card.Footer>
    </Card>
  );
}

export function DoubtForm({ cls, subjects, lang }) {
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [question, setQuestion] = useState("");
  const [mine, setMine] = useState(() => JSON.parse(localStorage.getItem("squad-doubts") || "[]"));
  const [error, setError] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    if (!question.trim()) { setError(lang === "hi" ? "प्रश्न लिखना ज़रूरी है।" : "Please write your question."); return; }
    setError("");
    try {
      const entry = await post("/api/doubts", { name, class: cls, subject, question });
      const next = [entry, ...mine];
      setMine(next); localStorage.setItem("squad-doubts", JSON.stringify(next));
      setQuestion("");
    } catch { setError("Server not reachable. Your doubt was not saved."); }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <form onSubmit={submit} className="space-y-5">
        <div>
          <AlignLabel.Root htmlFor="doubt-name">{lang === "hi" ? "आपका नाम" : "Your name"} <AlignLabel.Sub>{lang === "hi" ? "(वैकल्पिक)" : "(optional)"}</AlignLabel.Sub></AlignLabel.Root>
          <AlignInput.Root>
            <AlignInput.Wrapper>
              <AlignInput.Input id="doubt-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Aarav" />
            </AlignInput.Wrapper>
          </AlignInput.Root>
        </div>
        <div>
          <AlignLabel.Root>{lang === "hi" ? "विषय" : "Subject"}</AlignLabel.Root>
          <AlignSelect.Root value={subject} onValueChange={setSubject}>
            <AlignSelect.Trigger>
              <AlignSelect.Value placeholder={lang === "hi" ? "विषय चुनें" : "Choose a subject"} />
            </AlignSelect.Trigger>
            <AlignSelect.Content>
              {subjects.map((s) => <AlignSelect.Item key={s} value={s}>{s}</AlignSelect.Item>)}
            </AlignSelect.Content>
          </AlignSelect.Root>
        </div>
        <div>
          <AlignLabel.Root htmlFor="doubt-q">{lang === "hi" ? "आपका प्रश्न" : "Your question"} <AlignLabel.Asterisk /></AlignLabel.Root>
          <AlignTextarea.Root
            id="doubt-q" value={question} maxLength={1000}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={lang === "hi" ? "जहाँ अटके हैं, वहीं से लिखें…" : "Write exactly where you got stuck…"}
            hasError={!!error}
          >
            <AlignTextarea.CharCounter current={question.length} max={1000} />
          </AlignTextarea.Root>
          {error && <p className="text-sm font-bold text-[var(--chilli)] mt-1">{error}</p>}
        </div>
        <button type="submit" className="btn btn-accent btn-lg min-h-12">{lang === "hi" ? "संदेह भेजें" : "Send my doubt"}</button>
        <p className="text-sm text-[var(--ink-soft)]">{lang === "hi" ? `कक्षा ${cls} के नाम से जाएगा। शिक्षक समीक्षा के बाद उत्तर मिलेगा: अभी कोई खाता नहीं चाहिए।` : `Sent as Class ${cls}. Answered after teacher review: no account needed yet.`}</p>
      </form>
      <div>
        <h3 className="text-xl mb-3">{lang === "hi" ? "मेरे भेजे संदेह" : "Doubts I sent"}</h3>
        {mine.length === 0 && <p className="text-[var(--ink-soft)]">{lang === "hi" ? "अभी कोई संदेह नहीं भेजा।" : "Nothing sent yet. Your first doubt can be small."}</p>}
        <ul className="divide-y divide-[var(--stroke-soft-200)] border-y-2 border-[var(--line)]">
          {mine.map((d) => (
            <li key={d.id} className="py-3">
              <p className="font-medium">{d.question}</p>
              <p className="text-sm text-[var(--ink-soft)]">{d.subject || ": "}, {d.status}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
