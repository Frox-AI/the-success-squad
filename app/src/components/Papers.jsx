import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { Icon } from "./ui.jsx";

/* Sample papers library. Consumes /api/papers (search/filter/pagination/facets).
   Clicking a paper opens the IN-SITE viewer (/papers/view), which streams it
   through GET /api/papers/view?url=... — no redirect as the primary action.
   Source attribution stays on every row. */
export default function Papers({ lang, defaultClass }) {
  const [f, setF] = useState({ q: "", class: defaultClass ? String(defaultClass) : "", subject: "", year: "", type: "" });
  const [data, setData] = useState({ items: [], total: 0, pages: 1, facets: { subjects: [], years: [], types: [], classes: [] }, origin: "" });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  useEffect(() => { setPage(1); }, [f]);
  useEffect(() => {
    const p = new URLSearchParams({ page, per: 24 });
    Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
    let live = true;
    setLoading(true);
    api(`/api/papers?${p}`).then((d) => { if (live) { setData(d); setLoading(false); } })
      .catch(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [f, page]);

  const sel = (key, label, options) => (
    <select aria-label={label} className="select select-bordered min-h-11 border-2" value={f[key]}
      onChange={(e) => setF({ ...f, [key]: e.target.value })}>
      <option value="">{label}</option>
      {options.map((o) => <option key={o} value={o}>{key === "class" ? `Class ${o}` : o}</option>)}
    </select>
  );

  const viewHref = (p) => {
    const q = new URLSearchParams({ url: p.url, title: p.title || "Sample paper", source: p.source || "" });
    return `/papers/view?${q}`;
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2 mb-3">
        <input aria-label="Search papers" className="input input-bordered min-h-11 border-2 grow min-w-52"
          placeholder={lang === "hi" ? "पेपर खोजें…" : "Search papers…"}
          value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
        {sel("class", lang === "hi" ? "सभी कक्षाएँ" : "All classes", data.facets.classes)}
        {sel("subject", lang === "hi" ? "विषय" : "Subject", data.facets.subjects)}
        {sel("year", lang === "hi" ? "वर्ष" : "Year", data.facets.years)}
        {sel("type", lang === "hi" ? "प्रकार" : "Type", data.facets.types)}
      </div>
      <p className="font-semibold mb-5 tabular">
        {loading ? (lang === "hi" ? "पेपर लोड हो रहे हैं…" : "Loading papers…") : <>{data.total.toLocaleString("en-IN")} {lang === "hi" ? "पेपर" : "papers"}.</>}{" "}
        {lang === "hi"
          ? "हर पेपर यहीं, इस वेबसाइट के अंदर खुलता है। स्रोत का नाम हर पेपर के साथ लिखा है।"
          : "Every paper opens right here, inside this site. The source is named on every paper."}
      </p>
      {loading ? (
          <div className="grid gap-3" role="status" aria-label={lang === "hi" ? "लोड हो रहा है" : "Loading"}>
            {[0,1,2,3].map((i) => <div key={i} className="skeleton h-16 w-full border-2 border-inkfixed rounded-2xl" />)}
          </div>
        ) : <div className="grid gap-3">
        {data.items.map((p, i) => (
          <Link key={p.url + i} to={viewHref(p)}
            className="card-pop card-pop-sm lift flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 min-h-14">
            <span className="tabular font-black text-lg text-[var(--indigo)] w-10">
              {String((page - 1) * 24 + i + 1).padStart(2, "0")}
            </span>
            <span className="font-bold grow min-w-52">{p.title}</span>
            <span className="badge border-2 border-inkfixed bg-marigold text-inkfixed font-bold">{p.type}</span>
            {p.language && <span className="badge badge-ghost border-2 font-semibold">{p.language}</span>}
            <span className="text-sm font-semibold text-[var(--ink-soft)]">{p.source}</span>
            <span className="inline-flex items-center gap-1 font-black text-[var(--rani)]">
              <Icon name="file" className="size-5" />{lang === "hi" ? "पढ़ें" : "Read"}
            </span>
          </Link>
        ))}
        {!loading && data.items.length === 0 && (
          <p className="card-pop p-8 text-lg">{lang === "hi" ? "कोई पेपर नहीं मिला। फ़िल्टर बदलकर देखें।" : "No papers match. Try different filters."}</p>
        )}
      </div>}
      <div className="join mt-6">
        <button className="join-item btn min-h-11" disabled={page <= 1} onClick={() => setPage(page - 1)}>Prev</button>
        <button className="join-item btn min-h-11 tabular">{page} / {Math.max(1, data.pages)}</button>
        <button className="join-item btn min-h-11" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}
