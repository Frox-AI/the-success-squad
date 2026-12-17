import { useEffect, useRef, useState } from "react";

/* Colour worlds: every page and subject owns a flat colour.
   Text pairs computed for contrast (white on all except marigold, ink on marigold). */
export const WORLDS = {
  marigold: { bg: "var(--marigold)", fg: "var(--ink-fixed)" },
  rani: { bg: "var(--rani)", fg: "var(--paper-white)" },
  teal: { bg: "var(--teal)", fg: "var(--paper-white)" },
  chilli: { bg: "var(--chilli)", fg: "var(--paper-white)" },
  leaf: { bg: "#0f5a34", fg: "var(--paper-white)" },
  indigo: { bg: "#27348b", fg: "var(--paper-white)" },
  ink: { bg: "var(--ink-fixed)", fg: "var(--paper-white)" },
  night: { bg: "#101418", fg: "#f5f2e8" },
};
export const CLASS_WORLDS = ["rani", "teal", "marigold", "leaf", "indigo", "chilli", "teal", "rani", "indigo", "marigold"];

const SUBJECT_WORLD = [
  [/math/i, "indigo"], [/science|physics|chem|bio/i, "teal"], [/english/i, "rani"],
  [/hindi/i, "marigold"], [/social|history|geo|civics/i, "chilli"], [/computer|it\b/i, "leaf"],
  [/evs|environment/i, "leaf"], [/art|music|dance/i, "rani"], [/physical|sport/i, "leaf"],
  [/economics|business|account/i, "indigo"],
];
export function subjectWorld(subject = "") {
  for (const [re, w] of SUBJECT_WORLD) if (re.test(subject)) return WORLDS[w];
  const keys = Object.keys(WORLDS).slice(0, 6);
  let h = 0; for (const c of subject) h = (h * 31 + c.charCodeAt(0)) % 997;
  return WORLDS[keys[h % keys.length]];
}

export function SubjectChip({ subject }) {
  const w = subjectWorld(subject);
  return (
    <span className="inline-block rounded-full border-2 border-inkfixed px-2.5 py-0.5 text-sm font-bold"
      style={{ background: w.bg, color: w.fg }}>{subject}</span>
  );
}

/* Scroll reveal. Content is visible without JS: the hidden state is only
   applied after mount, and removed on intersection or reduced motion. */
export function Reveal({ children, className = "", tilt = 0, delay = 0, as: Tag = "div" }) {
  const ref = useRef(null);
  const [state, setState] = useState("visible");
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setState("hidden");
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { setState("in"); io.disconnect(); } }),
      { threshold: 0.12 }
    );
    io.observe(el);
    const fallback = setTimeout(() => setState("in"), 1600);
    return () => { io.disconnect(); clearTimeout(fallback); };
  }, []);
  return (
    <Tag ref={ref} className={`${state === "visible" ? "" : `reveal ${state === "in" ? "in" : ""}`} ${className}`}
      style={{ "--tilt": `${tilt}deg`, transitionDelay: `${delay}ms` }}>
      {children}
    </Tag>
  );
}

/* Animated counter (transform-free, tabular numbers, reduced-motion safe). */
export function Counter({ value, suffix = "" }) {
  const [n, setN] = useState(value);
  const ref = useRef(null);
  useEffect(() => {
    if (typeof value !== "number") return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setN(value); return; }
    let raf; const t0 = performance.now(); const dur = 1100;
    const tick = (now) => {
      const p = Math.min(1, (now - t0) / dur);
      setN(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span ref={ref} className="tabular">{typeof n === "number" ? n.toLocaleString("en-IN") : n}{suffix}</span>;
}

/* Page hero: a full colour block. Sticker sits in flow above the headline,
   never on top of text. One idea, big type. */
export function PageHero({ world = "teal", sticker, title, sub, children }) {
  const w = WORLDS[world];
  return (
    <div style={{ background: w.bg, color: w.fg }} className="border-b-[3px] border-inkfixed">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 pt-12 pb-14">
        {sticker && (
          <p className="mb-5">
            <span className="sticker text-lg" style={{ background: "var(--paper-white)", color: "var(--ink-fixed)" }}>{sticker}</span>
          </p>
        )}
        <h1 className="text-5xl sm:text-7xl uppercase max-w-4xl">{title}</h1>
        {sub && <p className="mt-4 text-lg sm:text-xl max-w-2xl font-medium">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

export function SectionTitle({ no, world = "rani", children, note }) {
  const w = WORLDS[world];
  return (
    <div className="flex flex-wrap items-center gap-4 mb-8">
      <span className="tabular inline-flex items-center justify-center size-12 rounded-xl border-[2.5px] border-inkfixed text-xl font-black shadow-[3px_3px_0_var(--shadow-ink)]"
        style={{ background: w.bg, color: w.fg }}>{no}</span>
      <h2 className="text-3xl sm:text-5xl uppercase">{children}</h2>
      {note && <span className="sticker sticker-r text-base ml-auto" style={{ background: "var(--marigold)", color: "var(--ink-fixed)" }}>{note}</span>}
    </div>
  );
}

/* The Squad: geometric student characters drawn in code. Flat shapes,
   thick ink outlines, each kid a colour world. No stock, no AI image. */
export function SquadMascot({ className = "" }) {
  const kid = (x, skin, shirt, hair, flip = false) => (
    <g transform={`translate(${x} 0) ${flip ? "scale(-1 1) translate(-120 0)" : ""}`}>
      <rect x="34" y="118" width="52" height="74" rx="14" fill={shirt} stroke="var(--ink-fixed)" strokeWidth="5" />
      <rect x="42" y="188" width="14" height="44" rx="6" fill="var(--ink-fixed)" />
      <rect x="64" y="188" width="14" height="44" rx="6" fill="var(--ink-fixed)" />
      <circle cx="60" cy="78" r="40" fill={skin} stroke="var(--ink-fixed)" strokeWidth="5" />
      <path d="M22 72 Q24 34 60 34 Q96 34 98 72 Q78 52 60 54 Q40 52 22 72Z" fill={hair} stroke="var(--ink-fixed)" strokeWidth="4" />
      <circle cx="46" cy="80" r="4.5" fill="var(--ink-fixed)" />
      <circle cx="74" cy="80" r="4.5" fill="var(--ink-fixed)" />
      <path d="M48 96 Q60 106 72 96" fill="none" stroke="var(--ink-fixed)" strokeWidth="4.5" strokeLinecap="round" />
      <circle cx="36" cy="92" r="6" fill="var(--rani-bright)" opacity="0.55" />
      <circle cx="84" cy="92" r="6" fill="var(--rani-bright)" opacity="0.55" />
    </g>
  );
  return (
    <svg viewBox="0 0 560 260" className={className} role="img"
      aria-label="The Success Squad: four students with a book, a rocket and a trophy">
      {/* rocket */}
      <g transform="translate(452 6) rotate(18)">
        <path d="M30 0 Q58 34 54 84 L6 84 Q2 34 30 0Z" fill="var(--paper-white)" stroke="var(--ink-fixed)" strokeWidth="5" />
        <circle cx="30" cy="42" r="13" fill="#00a19a" stroke="var(--ink-fixed)" strokeWidth="4" />
        <path d="M6 84 L-12 116 L14 104Z" fill="var(--chilli)" stroke="var(--ink-fixed)" strokeWidth="4" />
        <path d="M54 84 L72 116 L46 104Z" fill="var(--chilli)" stroke="var(--ink-fixed)" strokeWidth="4" />
        <path d="M18 92 Q30 128 42 92 Q30 104 18 92Z" fill="var(--marigold)" stroke="var(--ink-fixed)" strokeWidth="4" />
      </g>
      {/* trophy */}
      <g transform="translate(6 96)">
        <path d="M14 0 H74 L68 44 Q44 62 20 44Z" fill="var(--marigold)" stroke="var(--ink-fixed)" strokeWidth="5" />
        <path d="M14 8 Q-8 14 8 34" fill="none" stroke="var(--ink-fixed)" strokeWidth="5" />
        <path d="M74 8 Q96 14 80 34" fill="none" stroke="var(--ink-fixed)" strokeWidth="5" />
        <rect x="38" y="54" width="12" height="18" fill="var(--ink-fixed)" />
        <rect x="24" y="72" width="40" height="10" rx="3" fill="var(--ink-fixed)" />
        <path d="M44 12 l4.5 9 10 1.4 -7.2 7 1.7 9.9 -9 -4.7 -9 4.7 1.7 -9.9 -7.2 -7 10 -1.4Z" fill="var(--paper-white)" stroke="var(--ink-fixed)" strokeWidth="2.5" />
      </g>
      {kid(84, "#f2b880", "var(--rani)", "var(--ink-fixed)")}
      {kid(196, "#b96f3e", "var(--teal)", "var(--ink-fixed)")}
      {kid(308, "#ffd9a8", "#27348b", "#3a2410", true)}
      {/* open book held by front kid */}
      <g transform="translate(196 150)">
        <path d="M60 10 Q32 -4 4 6 L4 52 Q32 42 60 56 Q88 42 116 52 L116 6 Q88 -4 60 10Z"
          fill="var(--paper-white)" stroke="var(--ink-fixed)" strokeWidth="5" />
        <path d="M60 10 L60 56" stroke="var(--ink-fixed)" strokeWidth="4" />
        <path d="M14 16 Q34 9 50 16 M14 28 Q34 21 50 28 M70 16 Q86 9 106 16 M70 28 Q86 21 106 28"
          stroke="var(--rani)" strokeWidth="4" strokeLinecap="round" fill="none" />
      </g>
      {/* pencil */}
      <g transform="translate(430 168) rotate(24)">
        <rect x="0" y="0" width="20" height="64" fill="var(--marigold)" stroke="var(--ink-fixed)" strokeWidth="4" />
        <path d="M0 64 L10 86 L20 64Z" fill="#ffd9a8" stroke="var(--ink-fixed)" strokeWidth="4" />
        <path d="M6.5 77 L10 86 L13.5 77Z" fill="var(--ink-fixed)" />
        <rect x="0" y="-10" width="20" height="12" fill="var(--rani-bright)" stroke="var(--ink-fixed)" strokeWidth="4" />
      </g>
      {/* ground dashes */}
      <path d="M20 244 H540" stroke="var(--ink-fixed)" strokeWidth="5" strokeLinecap="round" strokeDasharray="2 18" />
    </svg>
  );
}

/* Bold flat subject/section icons (inline SVG, currentColor, 2px+ strokes) */
export function Icon({ name, className = "size-8" }) {
  const p = {
    book: <path d="M6 4h13v17H8a2 2 0 0 1-2-2V4Zm0 15a2 2 0 0 1 2-2h11" />,
    pencil: <path d="m14 5 5 5L8 21H3v-5L14 5Zm-2 2 5 5" />,
    target: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /></>,
    file: <path d="M7 3h7l4 4v14H7V3Zm7 0v4h4M10 12h5m-5 4h5" />,
    game: <><rect x="3" y="8" width="18" height="10" rx="5" /><path d="M8 11v4M6 13h4" /><circle cx="16" cy="12" r="1.2" fill="currentColor" /><circle cx="18.5" cy="14.5" r="1.2" fill="currentColor" /></>,
    chat: <path d="M4 5h16v11H9l-5 4V5Zm4 4h8m-8 3.5h5" />,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5A2.6 2.6 0 1 1 12 12.6V15" /><circle cx="12" cy="17.6" r="1.2" fill="currentColor" /></>,
    flask: <path d="M10 3h4m-3 0v6l-5 9a2 2 0 0 0 1.8 3h8.4A2 2 0 0 0 18 18l-5-9V3M8 15h8" />,
    trophy: <path d="M7 4h10v5a5 5 0 0 1-10 0V4Zm0 1H4a3 3 0 0 0 3.4 4M17 5h3a3 3 0 0 1-3.4 4M12 14v3m-4 4h8m-8 0 1-4h6l1 4" />,
    rocket: <path d="M12 15c5-4 7-9 7-12-3 0-8 2-12 7l-3 7 7-3 1 1Zm-5.5-.5a2.5 2.5 0 1 1 3-3 2.5 2.5 0 0 1-3 3ZM5 15l-2 6 6-2" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.5 2" /></>,
    check: <path d="m4.5 12.5 5 5L20 6.5" />,
  }[name] || <circle cx="12" cy="12" r="9" />;
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p}</svg>
  );
}
