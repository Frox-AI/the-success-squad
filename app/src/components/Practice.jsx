import { useEffect, useMemo, useRef, useState } from "react";
import { Table, Progress } from "antd";
import { api } from "../lib/api.js";
import { SubjectChip } from "./ui.jsx";

/* Question bank + timed mock test. Data from /api/questions.
   Ant Design owns the results table; daisyUI owns buttons/badges. */

const qText = (q, lang) => (lang === "hi" && q.question_hi ? q.question_hi : q.question_en);
const qOpts = (q, lang) => (lang === "hi" && q.options_hi?.[0] ? q.options_hi : q.options_en);
const qWhy = (q, lang) => (lang === "hi" && q.explanation_hi ? q.explanation_hi : q.explanation_en);

export function QuestionBank({ cls, subjects, lang }) {
  const [subject, setSubject] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [source, setSource] = useState("");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState({});
  const [marks, setMarks] = useState(() => JSON.parse(localStorage.getItem("squad-bookmarks") || "[]"));

  useEffect(() => { setPage(1); }, [cls, subject, difficulty, source]);
  useEffect(() => {
    const p = new URLSearchParams({ class: cls, page, per: 6 });
    if (subject) p.set("subject", subject);
    if (difficulty) p.set("difficulty", difficulty);
    if (source) p.set("source", source);
    let live = true;
    setLoading(true);
    api(`/api/questions?${p}`).then((d) => { if (live) { setItems(d.items); setTotal(d.total); setLoading(false); } })
      .catch(() => { if (live) { setItems([]); setLoading(false); } });
    return () => { live = false; };
  }, [cls, subject, difficulty, source, page]);

  const toggleMark = (id) => {
    const next = marks.includes(id) ? marks.filter((m) => m !== id) : [...marks, id];
    setMarks(next); localStorage.setItem("squad-bookmarks", JSON.stringify(next));
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2 items-center mb-4">
        <select aria-label="Subject" className="select select-bordered min-h-11" value={subject} onChange={(e) => setSubject(e.target.value)}>
          <option value="">{lang === "hi" ? "सभी विषय" : "All subjects"}</option>
          {subjects.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select aria-label="Difficulty" className="select select-bordered min-h-11" value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
          <option value="">{lang === "hi" ? "हर स्तर" : "Any level"}</option>
          <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
        </select>
        <select aria-label="Question source" className="select select-bordered min-h-11" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">{lang === "hi" ? "सभी स्रोत" : "All sources"}</option>
          <option value="original">{lang === "hi" ? "हमारे अपने प्रश्न" : "Original questions"}</option>
          <option value="cbse-sqp">{lang === "hi" ? "CBSE सैंपल पेपर से" : "From CBSE sample papers"}</option>
        </select>
        <span className="badge badge-secondary badge-lg tabular border-2 border-inkfixed font-bold">{loading ? "…" : total} {lang === "hi" ? "प्रश्न" : "questions"}</span>
        <span className="sticker text-base" style={{ background: "var(--marigold)", color: "var(--ink-fixed)" }}>{lang === "hi" ? "पहले खुद सोचो, फिर उत्तर देखो" : "think first, then check"}</span>
      </div>
      {loading ? (
        <div className="grid gap-4 md:grid-cols-2" role="status" aria-label={lang === "hi" ? "लोड हो रहा है" : "Loading"}>
          {[0,1,2,3].map((i) => <div key={i} className="skeleton h-44 w-full border-2 border-inkfixed rounded-2xl" />)}
        </div>
      ) : items.length === 0 ? (
        <p className="py-8">{lang === "hi" ? "इस चुनाव में अभी प्रश्न नहीं हैं।" : "No questions for this choice yet."}</p>
      ) : (
      <div className="grid gap-4 md:grid-cols-2">
        {items.map((q, i) => {
          const done = picked[q.id] !== undefined;
          return (
            <article key={q.id} className="card-pop card-pop-sm p-5">
              <div className="flex gap-2 flex-wrap mb-2">
                <SubjectChip subject={q.subject} />
                <span className="badge badge-outline border-2 font-semibold">{q.chapter}</span>
                <span className="badge badge-ghost capitalize">{q.difficulty}</span>
                {q.type !== "mcq" && <span className="badge badge-accent border-2 border-inkfixed font-bold">{q.type}</span>}
                {q.source_label && <span className="badge border-2 border-inkfixed bg-indigo text-white font-bold" title={q.source_paper || undefined}>{q.source_label}</span>}
                <button className="btn btn-ghost btn-sm ml-auto min-h-11" aria-pressed={marks.includes(q.id)} onClick={() => toggleMark(q.id)}>
                  {marks.includes(q.id) ? "★ Saved" : "☆ Save"}
                </button>
              </div>
              <p className="font-medium whitespace-pre-line"><span className="tabular text-[var(--chilli)] font-bold">Q{(page - 1) * 6 + i + 1}.</span> {qText(q, lang)}</p>
              <div className="grid gap-2 mt-3">
                {qOpts(q, lang).map((o, oi) => {
                  let cls2 = "btn btn-outline justify-start h-auto min-h-11 py-2 text-left whitespace-normal";
                  if (done && oi === q.answer_index) cls2 = "btn btn-success justify-start h-auto min-h-11 py-2 text-left whitespace-normal";
                  else if (done && picked[q.id] === oi) cls2 = "btn btn-error justify-start h-auto min-h-11 py-2 text-left whitespace-normal";
                  return <button key={oi} className={cls2} onClick={() => setPicked({ ...picked, [q.id]: oi })}>{String.fromCharCode(65 + oi)}. {o}</button>;
                })}
              </div>
              {done && <p className="mt-3 border-l-2 border-[var(--rani)] pl-3 text-[0.95rem]">{qWhy(q, lang)}</p>}
            </article>
          );
        })}
      </div>)}
      <div className="join mt-5">
        <button className="join-item btn min-h-11" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
        <button className="join-item btn min-h-11 tabular">{page} / {Math.max(1, Math.ceil(total / 6))}</button>
        <button className="join-item btn min-h-11" disabled={page * 6 >= total} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}

export function MockTest({ cls, lang }) {
  const [phase, setPhase] = useState("idle"); // idle | running | done
  const [qs, setQs] = useState([]);
  const [answers, setAnswers] = useState({});
  const [review, setReview] = useState([]);
  const [cur, setCur] = useState(0);
  const [left, setLeft] = useState(600);
  const timer = useRef(null);

  const start = async () => {
    const d = await api(`/api/questions?class=${cls}&per=100`);
    const shuffled = [...d.items].sort(() => Math.random() - 0.5).slice(0, 10);
    setQs(shuffled); setAnswers({}); setReview([]); setCur(0); setLeft(600); setPhase("running");
  };
  useEffect(() => {
    if (phase !== "running") return;
    timer.current = setInterval(() => setLeft((s) => {
      if (s <= 1) { clearInterval(timer.current); setPhase("done"); return 0; }
      return s - 1;
    }), 1000);
    return () => clearInterval(timer.current);
  }, [phase]);

  const result = useMemo(() => {
    let correct = 0, wrong = 0;
    qs.forEach((q) => {
      if (answers[q.id] === undefined) return;
      if (answers[q.id] === q.answer_index) correct++; else wrong++;
    });
    return { correct, wrong, skipped: qs.length - correct - wrong };
  }, [qs, answers]);

  if (phase === "idle") return (
    <div className="card-pop p-6 sm:p-8">
      <p className="mb-4">{lang === "hi" ? `कक्षा ${cls}, 10 प्रश्न, 10 मिनट। असली परीक्षा जैसा अभ्यास।` : `Class ${cls}, 10 questions, 10 minutes. Exam-hall practice, no pressure.`}</p>
      <button className="btn btn-primary btn-lg min-h-12" onClick={start}>{lang === "hi" ? "टेस्ट शुरू करें" : "Start the test"}</button>
    </div>
  );

  if (phase === "done") return (
    <div>
      <div className="flex flex-wrap gap-6 items-center mb-5">
        <Progress type="circle" percent={qs.length ? Math.round((result.correct / qs.length) * 100) : 0} strokeColor="var(--rani)" />
        <div className="tabular">
          <p><strong>{result.correct}</strong> correct, <strong>{result.wrong}</strong> wrong, <strong>{result.skipped}</strong> skipped</p>
          <p className="mt-2"><span className="sticker" style={{ background: "var(--marigold)", color: "var(--ink-fixed)" }}>{result.correct >= 7 ? "good, keep going" : "revise the red ones, try again"}</span></p>
          <button className="btn btn-secondary min-h-11 mt-2" onClick={() => setPhase("idle")}>New test</button>
        </div>
      </div>
      <Table
        size="medium" bordered pagination={false} rowKey="id"
        dataSource={qs}
        columns={[
          { title: "#", render: (_, __, i) => i + 1, width: 48 },
          { title: "Question", render: (_, q) => <span className="whitespace-pre-line">{qText(q, lang)}</span> },
          { title: "Your answer", render: (_, q) => answers[q.id] === undefined ? ": " : qOpts(q, lang)[answers[q.id]] },
          { title: "Correct", render: (_, q) => qOpts(q, lang)[q.answer_index] },
          { title: "Why", render: (_, q) => qWhy(q, lang) },
        ]}
        rowClassName={(q) => answers[q.id] === q.answer_index ? "" : "mock-wrong"}
      />
    </div>
  );

  const q = qs[cur];
  if (!q) return null;
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_220px]">
      <div className="card-pop p-6 sm:p-8">
        <div className="flex justify-between items-center mb-3">
          <span className="flex gap-2 flex-wrap"><SubjectChip subject={q.subject} /><span className="badge badge-outline border-2 font-semibold">{q.chapter}</span>{q.source_label && <span className="badge border-2 border-inkfixed bg-indigo text-white font-bold">{q.source_label}</span>}</span>
          <span className={`tabular font-bold text-lg ${left < 60 ? "text-[var(--chilli)]" : ""}`}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</span>
        </div>
        <p className="font-medium text-lg whitespace-pre-line">Q{cur + 1}. {qText(q, lang)}</p>
        <div className="grid gap-2 mt-4">
          {qOpts(q, lang).map((o, oi) => (
            <button key={oi} aria-pressed={answers[q.id] === oi}
              className={`btn justify-start h-auto min-h-11 py-2 text-left whitespace-normal ${answers[q.id] === oi ? "btn-primary" : "btn-outline"}`}
              onClick={() => setAnswers({ ...answers, [q.id]: oi })}>{String.fromCharCode(65 + oi)}. {o}</button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mt-5">
          <button className="btn btn-ghost min-h-11" disabled={cur === 0} onClick={() => setCur(cur - 1)}>Prev</button>
          <button className="btn btn-ghost min-h-11" disabled={cur === qs.length - 1} onClick={() => setCur(cur + 1)}>Next</button>
          <button className="btn btn-outline btn-warning min-h-11" aria-pressed={review.includes(q.id)}
            onClick={() => setReview(review.includes(q.id) ? review.filter((r) => r !== q.id) : [...review, q.id])}>
            {review.includes(q.id) ? "Marked ✓" : "Mark for review"}
          </button>
          <button className="btn btn-accent min-h-11 ml-auto" onClick={() => { if (confirm("Submit the test?")) setPhase("done"); }}>Submit</button>
        </div>
      </div>
      <div>
        <p className="font-semibold mb-2">Answer sheet</p>
        <div className="grid grid-cols-5 gap-2">
          {qs.map((qq, i) => (
            <button key={qq.id} onClick={() => setCur(i)} aria-label={`Question ${i + 1}`}
              className={`btn btn-square min-h-11 tabular ${i === cur ? "btn-primary" : answers[qq.id] !== undefined ? "btn-success" : "btn-outline"} ${review.includes(qq.id) ? "ring-2 ring-[var(--marigold)]" : ""}`}>{i + 1}</button>
          ))}
        </div>
        <p className="text-sm mt-3 text-[var(--ink-soft)]">Green = answered. Gold ring = review.</p>
      </div>
    </div>
  );
}
