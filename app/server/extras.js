// Extras APIs for The Success Squad: planner, reminders, focus/Pomodoro,
// formulas, word-of-the-day/dictionary, periodic table, geography quiz,
// achievements/XP/streak-freezes, certificates, parent view + share links,
// teacher doubt inbox, community polls, events, offline packs, data
// export, help/FAQ.
//
// Registered from index.js via registerExtras(app, ctx). ctx is the shared
// module context (requireAuth, requireRole, publicUser, notExcluded,
// validClassLevel, getUsers, loadBooks, loadPapers, questions); only
// requireAuth/requireRole are strictly required, the rest degrade
// gracefully. All writable state is JSON under DATA_DIR via stores.js,
// read fresh per request and written atomically (same pattern as
// platform.js), so concurrent modules never serve stale copies.
//
// Stores (DATA_DIR): planner.json {userId:[tasks]},
// focus.json {userId:[sessions]}, certificates.json {userId:[certs]},
// achievements.json {userId:{usedFreezeDates:[]}},
// parent-shares.json {items:[shares]}, polls.json {items:[polls]},
// events.json {items:[events]}, doubts.json [doubts] (the pre-existing
// legacy store — see the doubts section for backward compatibility).
// Read-only content: app/data/formulas.json, app/data/words.json;
// elements + geography bank are embedded below (standard reference data).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { readStore, writeStore } from "./stores.js";

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const appDataDir = path.join(serverDir, "..", "data");
const nowIso = () => new Date().toISOString();
const cleanStr = (v, max) => String(v ?? "").trim().slice(0, max);
const EXCLUDED_SUBJECT = /sanskrit|hindi|[\u0900-\u097F]/i;

/* ---------------- dates (IST calendar, matching reader.js) ------------- */
const istDate = (date = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function isValidDateStr(v) {
  if (!DATE_RE.test(String(v || ""))) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const addDays = (dateStr, n) =>
  new Date(Date.parse(`${dateStr}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const diffDays = (a, b) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/** Current/longest streak over a set of YYYY-MM-DD active days.
 *  Current streak counts back from today, or yesterday if today is not
 *  active yet (the day is not over). Freeze dates count as active. */
function streakOf(activeDays) {
  const days = [...activeDays].filter(isValidDateStr).sort();
  let longest = 0, run = 0, prev = null;
  for (const day of days) {
    run = prev !== null && diffDays(day, prev) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = day;
  }
  const set = new Set(days);
  const today = istDate();
  let current = 0;
  let cursor = set.has(today) ? today : addDays(today, -1);
  while (set.has(cursor)) { current++; cursor = addDays(cursor, -1); }
  return { current, longest, lastActiveDate: days[days.length - 1] || null };
}

/* ---------------- periodic table (118 elements) ------------------------ */
// symbol|name|atomicMass|group|categoryCode. Number/period are derived
// from position. Masses are standard atomic weights; for elements with no
// stable isotope the mass number of the longest-lived known isotope is
// given (conventional bracketed value). f-block group is null except
// La/Ac (group 3, the common school-table placement). Categories for
// 109-118 are predicted/unknown in most references, labelled "unknown".
const CATEGORIES = {
  alkali: "alkali metal", alkaline: "alkaline earth metal",
  transition: "transition metal", post: "post-transition metal",
  metalloid: "metalloid", nonmetal: "nonmetal", halogen: "halogen",
  noble: "noble gas", lanthanide: "lanthanide", actinide: "actinide",
  unknown: "unknown",
};
const ELEMENT_ROWS = `
H|Hydrogen|1.008|1|nonmetal
He|Helium|4.003|18|noble
Li|Lithium|6.94|1|alkali
Be|Beryllium|9.012|2|alkaline
B|Boron|10.81|13|metalloid
C|Carbon|12.011|14|nonmetal
N|Nitrogen|14.007|15|nonmetal
O|Oxygen|15.999|16|nonmetal
F|Fluorine|18.998|17|halogen
Ne|Neon|20.180|18|noble
Na|Sodium|22.990|1|alkali
Mg|Magnesium|24.305|2|alkaline
Al|Aluminium|26.982|13|post
Si|Silicon|28.085|14|metalloid
P|Phosphorus|30.974|15|nonmetal
S|Sulfur|32.06|16|nonmetal
Cl|Chlorine|35.45|17|halogen
Ar|Argon|39.948|18|noble
K|Potassium|39.098|1|alkali
Ca|Calcium|40.078|2|alkaline
Sc|Scandium|44.956|3|transition
Ti|Titanium|47.867|4|transition
V|Vanadium|50.942|5|transition
Cr|Chromium|51.996|6|transition
Mn|Manganese|54.938|7|transition
Fe|Iron|55.845|8|transition
Co|Cobalt|58.933|9|transition
Ni|Nickel|58.693|10|transition
Cu|Copper|63.546|11|transition
Zn|Zinc|65.38|12|transition
Ga|Gallium|69.723|13|post
Ge|Germanium|72.630|14|metalloid
As|Arsenic|74.922|15|metalloid
Se|Selenium|78.971|16|nonmetal
Br|Bromine|79.904|17|halogen
Kr|Krypton|83.798|18|noble
Rb|Rubidium|85.468|1|alkali
Sr|Strontium|87.62|2|alkaline
Y|Yttrium|88.906|3|transition
Zr|Zirconium|91.224|4|transition
Nb|Niobium|92.906|5|transition
Mo|Molybdenum|95.95|6|transition
Tc|Technetium|98|7|transition
Ru|Ruthenium|101.07|8|transition
Rh|Rhodium|102.91|9|transition
Pd|Palladium|106.42|10|transition
Ag|Silver|107.87|11|transition
Cd|Cadmium|112.41|12|transition
In|Indium|114.82|13|post
Sn|Tin|118.71|14|post
Sb|Antimony|121.76|15|metalloid
Te|Tellurium|127.60|16|metalloid
I|Iodine|126.90|17|halogen
Xe|Xenon|131.29|18|noble
Cs|Caesium|132.91|1|alkali
Ba|Barium|137.33|2|alkaline
La|Lanthanum|138.91|3|lanthanide
Ce|Cerium|140.12||lanthanide
Pr|Praseodymium|140.91||lanthanide
Nd|Neodymium|144.24||lanthanide
Pm|Promethium|145||lanthanide
Sm|Samarium|150.36||lanthanide
Eu|Europium|151.96||lanthanide
Gd|Gadolinium|157.25||lanthanide
Tb|Terbium|158.93||lanthanide
Dy|Dysprosium|162.50||lanthanide
Ho|Holmium|164.93||lanthanide
Er|Erbium|167.26||lanthanide
Tm|Thulium|168.93||lanthanide
Yb|Ytterbium|173.05||lanthanide
Lu|Lutetium|174.97||lanthanide
Hf|Hafnium|178.49|4|transition
Ta|Tantalum|180.95|5|transition
W|Tungsten|183.84|6|transition
Re|Rhenium|186.21|7|transition
Os|Osmium|190.23|8|transition
Ir|Iridium|192.22|9|transition
Pt|Platinum|195.08|10|transition
Au|Gold|196.967|11|transition
Hg|Mercury|200.59|12|transition
Tl|Thallium|204.38|13|post
Pb|Lead|207.2|14|post
Bi|Bismuth|208.98|15|post
Po|Polonium|209|16|post
At|Astatine|210|17|halogen
Rn|Radon|222|18|noble
Fr|Francium|223|1|alkali
Ra|Radium|226|2|alkaline
Ac|Actinium|227|3|actinide
Th|Thorium|232.04||actinide
Pa|Protactinium|231.04||actinide
U|Uranium|238.029||actinide
Np|Neptunium|237||actinide
Pu|Plutonium|244||actinide
Am|Americium|243||actinide
Cm|Curium|247||actinide
Bk|Berkelium|247||actinide
Cf|Californium|251||actinide
Es|Einsteinium|252||actinide
Fm|Fermium|257||actinide
Md|Mendelevium|258||actinide
No|Nobelium|259||actinide
Lr|Lawrencium|266||actinide
Rf|Rutherfordium|267|4|transition
Db|Dubnium|268|5|transition
Sg|Seaborgium|269|6|transition
Bh|Bohrium|270|7|transition
Hs|Hassium|277|8|transition
Mt|Meitnerium|278|9|unknown
Ds|Darmstadtium|281|10|unknown
Rg|Roentgenium|282|11|unknown
Cn|Copernicium|285|12|unknown
Nh|Nihonium|286|13|unknown
Fl|Flerovium|289|14|unknown
Mc|Moscovium|290|15|unknown
Lv|Livermorium|293|16|unknown
Ts|Tennessine|294|17|unknown
Og|Oganesson|294|18|unknown
`.trim();
const periodFor = (n) => (n <= 2 ? 1 : n <= 10 ? 2 : n <= 18 ? 3 : n <= 36 ? 4 : n <= 54 ? 5 : n <= 86 ? 6 : 7);
const ELEMENTS = ELEMENT_ROWS.split("\n").map((row, i) => {
  const [symbol, name, mass, group, category] = row.split("|");
  const number = i + 1;
  return {
    number, symbol, name, atomicMass: Number(mass),
    group: group === "" ? null : Number(group),
    period: periodFor(number), category: CATEGORIES[category] || category,
  };
});

/* ---------------- geography quiz bank ---------------------------------- */
// Answer stays server-side: GET returns questions+options only (shuffled
// deterministically by date), POST /api/geo-quiz/check scores them.
const GEO_BANK = [
  ["What is the capital of France?", ["London", "Paris", "Berlin", "Madrid"], 1],
  ["What is the capital of Japan?", ["Seoul", "Beijing", "Tokyo", "Bangkok"], 2],
  ["What is the capital of Australia?", ["Sydney", "Melbourne", "Perth", "Canberra"], 3],
  ["What is the capital of Canada?", ["Ottawa", "Toronto", "Vancouver", "Montreal"], 0],
  ["What is the capital of Nepal?", ["Pokhara", "Kathmandu", "Thimphu", "Dhaka"], 1],
  ["What is the capital of Bhutan?", ["Kathmandu", "Colombo", "Thimphu", "Kabul"], 2],
  ["What is the capital of Bangladesh?", ["Dhaka", "Islamabad", "Yangon", "Hanoi"], 0],
  ["What is the capital of Egypt?", ["Tripoli", "Khartoum", "Cairo", "Nairobi"], 2],
  ["What is the capital of Turkey (Türkiye)?", ["Istanbul", "Ankara", "Tehran", "Baghdad"], 1],
  ["What is the capital of New Zealand?", ["Auckland", "Wellington", "Christchurch", "Hamilton"], 1],
  ["What is the capital of South Korea?", ["Pyongyang", "Busan", "Seoul", "Taipei"], 2],
  ["What is the capital of Myanmar?", ["Yangon", "Mandalay", "Naypyidaw", "Vientiane"], 2],
  ["Which is generally considered the longest river in the world?", ["Amazon", "Nile", "Yangtze", "Mississippi"], 1],
  ["The Ganga flows into which water body?", ["Arabian Sea", "Bay of Bengal", "Indian Ocean at Kanyakumari", "Gulf of Khambhat"], 1],
  ["The Amazon river is mainly in which continent?", ["Africa", "Asia", "South America", "North America"], 2],
  ["The Yangtze is the longest river of which country?", ["Japan", "China", "Thailand", "Vietnam"], 1],
  ["Which is the longest river of peninsular India?", ["Krishna", "Kaveri", "Godavari", "Mahanadi"], 2],
  ["The Narmada river flows westwards into the…", ["Bay of Bengal", "Arabian Sea", "Gulf of Mannar", "Palk Strait"], 1],
  ["Victoria Falls is on which river?", ["Zambezi", "Congo", "Niger", "Limpopo"], 0],
  ["Which river is the longest in Europe?", ["Danube", "Rhine", "Volga", "Dnieper"], 2],
  ["The Yamuna is a tributary of which river?", ["Ganga", "Brahmaputra", "Indus", "Sutlej"], 0],
  ["Which country's flag is white with a single red circle in the centre?", ["South Korea", "Japan", "Bangladesh", "Palau"], 1],
  ["Which country's flag has a red maple leaf?", ["Switzerland", "Lebanon", "Canada", "Austria"], 2],
  ["Which country's flag has saffron, white and green bands with a navy-blue Ashoka Chakra?", ["Pakistan", "India", "Niger", "Ireland"], 1],
  ["Which country's flag is green and yellow with a blue globe and stars?", ["Argentina", "Brazil", "Portugal", "South Africa"], 1],
  ["Which is the only national flag that is not rectangular (or square)?", ["Switzerland", "Nepal", "Bhutan", "Vatican City"], 1],
  ["Which country's flag shows a dragon holding jewels?", ["Wales", "Bhutan", "Sri Lanka", "Mongolia"], 1],
  ["Which country's flag is green with a red disc slightly off-centre?", ["Japan", "Bangladesh", "Palau", "Maldives"], 1],
  ["How many stars are on the flag of the USA?", ["48", "50", "51", "52"], 1],
  ["Which country's flag has a white crescent and star on green, with a white stripe at the hoist?", ["Turkey", "Pakistan", "Mauritania", "Algeria"], 1],
  ["What is the capital of Germany?", ["Munich", "Hamburg", "Berlin", "Frankfurt"], 2],
  ["What is the capital of Kenya?", ["Nairobi", "Mombasa", "Kampala", "Dar es Salaam"], 0],
  ["What is the capital of Argentina?", ["Santiago", "Lima", "Buenos Aires", "Montevideo"], 2],
  ["What is the capital of Norway?", ["Stockholm", "Oslo", "Helsinki", "Copenhagen"], 1],
  ["The Brahmaputra flows through which Indian state before entering Bangladesh?", ["West Bengal", "Assam", "Bihar", "Odisha"], 1],
  ["Which country's flag is red with a white cross and is square in shape?", ["Denmark", "Switzerland", "Georgia", "Malta"], 1],
].map(([question, options, answerIndex], i) => ({
  id: `geo-${i + 1}`, question, options, answerIndex,
}));

/** Deterministic PRNG seeded from a string (date), so every student sees
 *  the same quiz/word on the same IST day and check can recompute it. */
function seededRng(seedStr) {
  let h = 2166136261;
  for (const ch of String(seedStr)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619); }
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(arr, rng) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
function geoQuizFor(dateStr) {
  const rng = seededRng(`geo:${dateStr}`);
  return shuffled(GEO_BANK, rng).slice(0, 10).map((q) => {
    const order = shuffled(q.options.map((_, i) => i), rng);
    return {
      id: q.id, question: q.question,
      options: order.map((i) => q.options[i]),
      answerIndex: order.indexOf(q.answerIndex), // server-side only
    };
  });
}

/* ---------------- help / FAQ ------------------------------------------- */
const FAQ = [
  ["How do I start learning?", "Pick your class on the home screen, open a subject, read the chapter, then practise questions and check the sample papers for that chapter."],
  ["Are the books and papers real?", "Yes. Books come from NCERT and open libraries, and sample papers are indexed from CBSE and other real sources. They open inside the app in the reader."],
  ["What if a book or paper does not open?", "Some sources block automated access or only provide catalogue details. The reader will say so honestly instead of showing a blank page; try another copy of the same book or paper."],
  ["How do streaks and XP work?", "Practising questions, finishing assignments, focus sessions and planner tasks earn XP. Studying on consecutive days builds your streak; a streak freeze can protect one missed day."],
  ["What is a streak freeze?", "A streak freeze protects your streak for one day you could not study. You start with one and earn more as your longest streak grows. Use it from Achievements."],
  ["How do I ask a doubt?", "Open Doubts, choose the subject and class, and write your question. A teacher answers from the doubt inbox; you will see the status change from open to answered."],
  ["How do certificates work?", "Finish a mock test or daily challenge and claim a certificate. Each certificate has a verification code anyone signed in can check."],
  ["Can my parents see my progress?", "Yes — open Parent View to see a summary and create a share link. The link shows only your study summary (no email or password) and expires after 7 days."],
  ["How do I download something for offline study?", "Open Offline Packs to see what is available for your class and subject, and download books or papers through the reader's download option."],
  ["How do I change accessibility settings?", "In Settings you can adjust font size, high contrast and dyslexia-friendly font. These are saved to your account."],
  ["I forgot my password. What can I do?", "Use the email-code (OTP) sign-in if it is enabled, or contact support using the contact details below. Never share your password or login code with anyone."],
  ["How do I delete my account or export my data?", "Settings has data export (a JSON download of your data) and account deletion. Deleting your account removes your sign-in immediately."],
].map(([question, answer]) => ({ question, answer }));

/* ---------------- module ------------------------------------------------ */
export function registerExtras(app, ctx = {}) {
  const { requireAuth, requireRole } = ctx;
  const teacherPlus = requireRole("teacher", "admin");
  const notExcluded = ctx.notExcluded || ((v) => !EXCLUDED_SUBJECT.test(String(v ?? "")));
  const validClassLevel = ctx.validClassLevel || ((v) =>
    v === null || v === undefined || (Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 10));
  const publicUser = ctx.publicUser || ((u) => {
    const { passHash, salt, ...rest } = u || {};
    return rest;
  });
  const getUsers = ctx.getUsers || (() => []);

  const loadContent = (file) => {
    try {
      const parsed = JSON.parse(readFileSync(path.join(appDataDir, file), "utf8"));
      return Array.isArray(parsed) ? parsed : parsed?.items || [];
    } catch { return []; }
  };
  const formulas = loadContent("formulas.json");
  const words = loadContent("words.json");

  /* store helpers */
  const perUserStore = (name) => {
    const store = readStore(name, {});
    return store && typeof store === "object" && !Array.isArray(store) ? store : {};
  };
  const userItems = (name, userId) => {
    const items = perUserStore(name)[userId];
    return Array.isArray(items) ? items : [];
  };
  const saveUserItems = (name, userId, items) => {
    const store = perUserStore(name);
    store[userId] = items;
    writeStore(name, store);
  };
  const itemsStore = (name) => {
    const store = readStore(name, { items: [] });
    if (Array.isArray(store)) return { items: store };
    if (!store || typeof store !== "object" || !Array.isArray(store.items)) return { items: [] };
    return store;
  };
  const validSubject = (res, subject) => {
    if (subject && !notExcluded(subject)) {
      res.status(400).json({ error: "That subject is not offered here." });
      return false;
    }
    return true;
  };
  const parseClassLevel = (v, fallback = null) => {
    if (v === null || v === undefined || v === "") return fallback;
    if (!validClassLevel(v)) return undefined;
    return Number(v);
  };

  /* shared stats (achievements / parent / reminders) */
  function userStats(user) {
    const attempts = userItems("progress.json", user.id);
    const correct = attempts.filter((a) => a?.correct).length;
    const assignmentsDone = itemsStore("assignments.json").items
      .filter((a) => (a.doneBy || []).includes(user.id)).length;
    const focus = userItems("focus.json", user.id);
    const focusMinutes = focus.reduce((n, s) => n + (Number(s.minutes) || 0), 0);
    const planner = userItems("planner.json", user.id);
    const plannerDone = planner.filter((t) => t.done).length;
    const community = readStore("community.json", { posts: [] });
    const posts = Array.isArray(community?.posts) ? community.posts : [];
    const communityPosts = posts.filter((p) => p.authorId === user.id).length;
    const communityComments = posts.reduce(
      (n, p) => n + (p.comments || []).filter((c) => c.authorId === user.id).length, 0);
    const certificates = userItems("certificates.json", user.id).length;

    const activeDays = new Set();
    for (const a of attempts) if (a?.date) activeDays.add(a.date);
    for (const s of focus) if (s?.date) activeDays.add(s.date);
    for (const t of planner) if (t.done && t.completedAt) activeDays.add(istDate(new Date(t.completedAt)));
    const freezeState = perUserStore("achievements.json")[user.id] || {};
    const usedFreezeDates = Array.isArray(freezeState.usedFreezeDates) ? freezeState.usedFreezeDates : [];
    const streak = streakOf(new Set([...activeDays, ...usedFreezeDates]));

    // XP: same base as the leaderboard (attempt 2, correct 10 total,
    // assignment 20) plus focus/planner/community/certificate bonuses.
    const xpBreakdown = {
      practice: attempts.reduce((n, a) => n + (a?.correct ? 10 : 2), 0),
      assignments: assignmentsDone * 20,
      focus: focusMinutes, // 1 XP per focused minute
      planner: plannerDone * 5,
      community: communityPosts * 5 + communityComments * 2,
      certificates: certificates * 25,
    };
    const xp = Object.values(xpBreakdown).reduce((a, b) => a + b, 0);
    const level = Math.floor(Math.sqrt(xp / 100)) + 1;
    const nextLevelXp = 100 * level * level;
    // One freeze to start, +1 for every 7 days of longest streak.
    const streakFreezes = Math.max(0, 1 + Math.floor(streak.longest / 7) - usedFreezeDates.length);

    return {
      attempts: attempts.length, correct,
      accuracy: attempts.length ? Math.round((correct / attempts.length) * 1000) / 10 : 0,
      assignmentsDone, focusSessions: focus.length, focusMinutes,
      plannerTasks: planner.length, plannerDone,
      communityPosts, communityComments, certificates,
      xp, xpBreakdown, level, nextLevelXp,
      xpToNextLevel: Math.max(0, nextLevelXp - xp),
      streak: streak.current, longestStreak: streak.longest,
      lastActiveDate: streak.lastActiveDate, streakFreezes, usedFreezeDates,
      activeDays,
    };
  }

  /* ================= 1. study planner ================================= */
  const sortTasks = (items) => [...items].sort((a, b) =>
    `${a.date} ${a.time || "99:99"}`.localeCompare(`${b.date} ${b.time || "99:99"}`));
  app.get("/api/planner/tasks", requireAuth, (req, res) => {
    let items = sortTasks(userItems("planner.json", req.user.id));
    if (req.query.date) items = items.filter((t) => t.date === String(req.query.date));
    if (req.query.done !== undefined) {
      const want = String(req.query.done) === "true";
      items = items.filter((t) => Boolean(t.done) === want);
    }
    res.json({ items, tasks: items, total: items.length });
  });
  app.post("/api/planner/tasks", requireAuth, (req, res) => {
    const title = cleanStr(req.body?.title, 200);
    const subject = cleanStr(req.body?.subject, 80) || "General";
    const date = cleanStr(req.body?.date, 10);
    const time = req.body?.time ? cleanStr(req.body.time, 5) : null;
    if (!title) return res.status(400).json({ error: "Title is required." });
    if (!isValidDateStr(date)) return res.status(400).json({ error: "date must be a valid YYYY-MM-DD date." });
    if (time !== null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      return res.status(400).json({ error: "time must be HH:MM (24-hour)." });
    }
    if (!validSubject(res, subject)) return;
    const task = {
      id: randomUUID(), title, subject, date, time,
      done: req.body?.done === true,
      completedAt: req.body?.done === true ? nowIso() : null,
      createdAt: nowIso(), updatedAt: nowIso(),
    };
    const items = [task, ...userItems("planner.json", req.user.id)].slice(0, 1000);
    saveUserItems("planner.json", req.user.id, items);
    res.status(201).json({ task, item: task });
  });
  app.post("/api/planner/tasks/:id/done", requireAuth, (req, res) => {
    const items = userItems("planner.json", req.user.id);
    const task = items.find((t) => t.id === req.params.id);
    if (!task) return res.status(404).json({ error: "Task not found." });
    task.done = typeof req.body?.done === "boolean" ? req.body.done : !task.done;
    task.completedAt = task.done ? nowIso() : null;
    task.updatedAt = nowIso();
    saveUserItems("planner.json", req.user.id, items);
    res.json({ task, item: task });
  });
  app.delete("/api/planner/tasks/:id", requireAuth, (req, res) => {
    const items = userItems("planner.json", req.user.id);
    const next = items.filter((t) => t.id !== req.params.id);
    if (next.length === items.length) return res.status(404).json({ error: "Task not found." });
    saveUserItems("planner.json", req.user.id, next);
    res.json({ ok: true, total: next.length });
  });

  /* ================= 2. revision reminders ============================ */
  app.get("/api/reminders", requireAuth, (req, res) => {
    const today = istDate();
    const tomorrow = addDays(today, 1);
    const items = [];
    for (const t of userItems("planner.json", req.user.id)) {
      if (t.done) continue;
      const when = t.date < today ? "overdue" : t.date === today ? "today" : t.date === tomorrow ? "tomorrow" : null;
      if (!when) continue;
      items.push({
        id: `planner:${t.id}`, type: "planner", when, date: t.date, time: t.time || null,
        title: t.title, subject: t.subject,
        detail: when === "overdue" ? `Planned for ${t.date} — still pending` : `Planned for ${when}${t.time ? ` at ${t.time}` : ""}`,
      });
    }
    for (const a of itemsStore("assignments.json").items) {
      if ((a.doneBy || []).includes(req.user.id)) continue;
      if (req.user.classLevel != null && a.classLevel !== req.user.classLevel) continue;
      const due = String(a.dueDate || "").slice(0, 10);
      if (!isValidDateStr(due)) continue;
      const inDays = diffDays(due, today);
      if (inDays > 7) continue;
      items.push({
        id: `assignment:${a.id}`, type: "assignment",
        when: inDays < 0 ? "overdue" : inDays === 0 ? "today" : inDays === 1 ? "tomorrow" : "upcoming",
        date: due, title: a.title, subject: a.subject, classLevel: a.classLevel,
        detail: inDays < 0 ? `Assignment was due ${due}` : `Assignment due ${due}`,
      });
    }
    // Spaced revision: topics last practised 3+ days ago (3-day and
    // 7-day revision points), oldest first, capped at 10.
    const groups = new Map();
    for (const a of userItems("progress.json", req.user.id)) {
      const date = a?.date || (a?.createdAt ? istDate(new Date(a.createdAt)) : null);
      if (!isValidDateStr(date)) continue;
      const key = `${a.subject || "General"}|${a.chapter || ""}`;
      const g = groups.get(key) || {
        subject: a.subject || "General", chapter: a.chapter || "",
        attempts: 0, correct: 0, lastDate: date,
      };
      g.attempts++; if (a.correct) g.correct++;
      if (date > g.lastDate) g.lastDate = date;
      groups.set(key, g);
    }
    const revision = [...groups.values()]
      .map((g) => ({ ...g, ageDays: diffDays(today, g.lastDate) }))
      .filter((g) => g.ageDays >= 3)
      .sort((a, b) => b.ageDays - a.ageDays)
      .slice(0, 10);
    for (const g of revision) {
      items.push({
        id: `revision:${g.subject}|${g.chapter}`, type: "revision",
        when: g.ageDays >= 7 ? "7-day revision" : "3-day revision",
        date: today, subject: g.subject, chapter: g.chapter || null,
        title: `Revise ${g.chapter || g.subject}`,
        detail: `Last practised ${g.ageDays} days ago (${g.correct}/${g.attempts} correct) — spaced revision is due.`,
        lastPractisedDate: g.lastDate, ageDays: g.ageDays,
      });
    }
    const order = { overdue: 0, today: 1, tomorrow: 2, upcoming: 3 };
    items.sort((a, b) => (order[a.when] ?? 4) - (order[b.when] ?? 4) || String(a.date).localeCompare(String(b.date)));
    res.json({
      items, total: items.length, date: today,
      counts: {
        planner: items.filter((i) => i.type === "planner").length,
        assignments: items.filter((i) => i.type === "assignment").length,
        revision: items.filter((i) => i.type === "revision").length,
      },
    });
  });

  /* ================= 3. Pomodoro / focus ============================== */
  const focusStats = (userId) => {
    const sessions = userItems("focus.json", userId);
    const today = istDate();
    const bySubject = {};
    for (const s of sessions) {
      bySubject[s.subject] = (bySubject[s.subject] || 0) + (Number(s.minutes) || 0);
    }
    const last7Days = Array.from({ length: 7 }, (_, i) => {
      const date = addDays(today, i - 6);
      return {
        date,
        minutes: sessions.filter((s) => s.date === date)
          .reduce((n, s) => n + (Number(s.minutes) || 0), 0),
      };
    });
    return {
      todayMinutes: sessions.filter((s) => s.date === today)
        .reduce((n, s) => n + (Number(s.minutes) || 0), 0),
      totalMinutes: sessions.reduce((n, s) => n + (Number(s.minutes) || 0), 0),
      sessions: sessions.length,
      streakDays: streakOf(new Set(sessions.map((s) => s.date))).current,
      bySubject, last7Days,
    };
  };
  app.post("/api/focus/sessions", requireAuth, (req, res) => {
    const minutes = Number(req.body?.minutes);
    const subject = cleanStr(req.body?.subject, 80) || "General";
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 480) {
      return res.status(400).json({ error: "minutes must be between 1 and 480." });
    }
    if (!validSubject(res, subject)) return;
    const session = {
      id: randomUUID(), minutes: Math.round(minutes), subject,
      date: istDate(), createdAt: nowIso(),
    };
    const items = [...userItems("focus.json", req.user.id), session].slice(-5000);
    saveUserItems("focus.json", req.user.id, items);
    res.status(201).json({ session, stats: focusStats(req.user.id) });
  });
  app.get("/api/focus/stats", requireAuth, (req, res) => {
    res.json({ ...focusStats(req.user.id), recent: userItems("focus.json", req.user.id).slice(-20).reverse() });
  });

  /* ================= 4. formula sheets (public content) =============== */
  app.get("/api/formulas", (req, res) => {
    let items = formulas;
    if (req.query.class) items = items.filter((f) => Number(f.class) === Number(req.query.class));
    if (req.query.subject) {
      items = items.filter((f) => String(f.subject).toLowerCase() === String(req.query.subject).toLowerCase());
    }
    if (req.query.q) {
      const q = String(req.query.q).toLowerCase();
      items = items.filter((f) => `${f.name} ${f.expression} ${f.subject}`.toLowerCase().includes(q));
    }
    res.json({ items, formulas: items, total: items.length });
  });

  /* ================= 5. word of the day / dictionary ================== */
  app.get("/api/word-of-day", (req, res) => {
    if (!words.length) return res.status(503).json({ error: "Word list is not available." });
    const date = isValidDateStr(req.query.date) ? String(req.query.date) : istDate();
    const dayNumber = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
    const word = words[((dayNumber % words.length) + words.length) % words.length];
    res.json({ date, ...word });
  });
  app.get("/api/dictionary", (req, res) => {
    const q = cleanStr(req.query.q, 60).toLowerCase();
    if (!q) return res.status(400).json({ error: "Pass ?q=word to look up." });
    const exact = words.find((w) => w.word.toLowerCase() === q);
    if (exact) return res.json({ found: true, ...exact });
    const suggestions = words
      .filter((w) => w.word.toLowerCase().startsWith(q) || w.word.toLowerCase().includes(q))
      .slice(0, 8).map((w) => w.word);
    // Honest not-found: this is a curated school word list, not a full
    // dictionary, so unknown words are reported rather than invented.
    return res.status(404).json({
      found: false, word: q, suggestions,
      error: `"${q}" is not in our curated word list yet.`,
    });
  });

  /* ================= 6. periodic table ================================ */
  app.get("/api/elements", (req, res) => {
    let items = ELEMENTS;
    if (req.query.category) {
      items = items.filter((e) => e.category.toLowerCase() === String(req.query.category).toLowerCase());
    }
    if (req.query.period) items = items.filter((e) => e.period === Number(req.query.period));
    if (req.query.group) items = items.filter((e) => e.group === Number(req.query.group));
    res.json({ items, elements: items, total: items.length });
  });
  app.get("/api/elements/:symbol", (req, res) => {
    const wanted = String(req.params.symbol || "").toLowerCase();
    const element = ELEMENTS.find((e) => e.symbol.toLowerCase() === wanted)
      || ELEMENTS.find((e) => e.name.toLowerCase() === wanted)
      || ELEMENTS.find((e) => e.number === Number(wanted));
    if (!element) return res.status(404).json({ error: "Element not found." });
    res.json({ element, ...element });
  });

  /* ================= 7. geography quiz ================================ */
  app.get("/api/geo-quiz", (req, res) => {
    const date = isValidDateStr(req.query.date) ? String(req.query.date) : istDate();
    const questions = geoQuizFor(date).map(({ answerIndex, ...q }) => q);
    res.json({ date, questions, items: questions, total: questions.length });
  });
  app.post("/api/geo-quiz/check", (req, res) => {
    const date = isValidDateStr(req.body?.date) ? String(req.body.date) : istDate();
    const quiz = geoQuizFor(date);
    const raw = req.body?.answers;
    // Accept [index,...], [{id,answerIndex},...] or {id:index}.
    const given = new Map();
    if (Array.isArray(raw)) {
      raw.forEach((a, i) => {
        if (a && typeof a === "object") {
          given.set(String(a.id || a.questionId || quiz[i]?.id || ""), Number(a.answerIndex ?? a.selectedIndex));
        } else if (quiz[i]) given.set(quiz[i].id, Number(a));
      });
    } else if (raw && typeof raw === "object") {
      for (const [id, idx] of Object.entries(raw)) given.set(id, Number(idx));
    } else {
      return res.status(400).json({ error: "Pass answers as an array of option indexes or {id: index}." });
    }
    const results = quiz.map((q) => {
      const selectedIndex = given.has(q.id) ? given.get(q.id) : null;
      return {
        id: q.id, question: q.question, options: q.options,
        selectedIndex, answerIndex: q.answerIndex,
        correct: selectedIndex === q.answerIndex,
      };
    });
    const score = results.filter((r) => r.correct).length;
    res.json({ date, score, total: quiz.length, results });
  });

  /* ================= 8. badges / achievements / XP ==================== */
  const BADGES = [
    ["first-steps", "First Steps", "Answer your first practice question", (s) => s.attempts, 1],
    ["practice-50", "Practice Pro", "Answer 50 practice questions", (s) => s.attempts, 50],
    ["practice-250", "Question Machine", "Answer 250 practice questions", (s) => s.attempts, 250],
    ["sharp-shooter", "Sharp Shooter", "Get 50 answers correct", (s) => s.correct, 50],
    ["accuracy-star", "Accuracy Star", "Reach 80% accuracy over at least 20 questions",
      (s) => (s.attempts >= 20 ? Math.floor(s.accuracy) : 0), 80],
    ["assignment-ace", "Assignment Ace", "Complete 5 assignments", (s) => s.assignmentsDone, 5],
    ["focus-60", "Focused Mind", "Study with focus sessions for 60 minutes in total", (s) => s.focusMinutes, 60],
    ["focus-600", "Deep Focus", "Study with focus sessions for 600 minutes in total", (s) => s.focusMinutes, 600],
    ["planner-10", "Planner Power", "Complete 10 planner tasks", (s) => s.plannerDone, 10],
    ["streak-3", "On a Roll", "Reach a 3-day study streak", (s) => s.longestStreak, 3],
    ["streak-7", "Week Warrior", "Reach a 7-day study streak", (s) => s.longestStreak, 7],
    ["streak-30", "Monthly Master", "Reach a 30-day study streak", (s) => s.longestStreak, 30],
    ["community-voice", "Community Voice", "Post or comment 5 times in the community",
      (s) => s.communityPosts + s.communityComments, 5],
    ["certified", "Certified Star", "Earn your first certificate", (s) => s.certificates, 1],
    ["level-5", "Level 5 Legend", "Reach level 5", (s) => s.level, 5],
  ];
  const achievementsPayload = (user) => {
    const s = userStats(user);
    const badges = BADGES.map(([id, name, description, metric, target]) => {
      const progress = Math.min(metric(s), target);
      return { id, name, description, target, progress, earned: metric(s) >= target };
    });
    const { activeDays, ...stats } = s;
    return {
      badges, earnedCount: badges.filter((b) => b.earned).length,
      xp: s.xp, xpBreakdown: s.xpBreakdown, level: s.level,
      nextLevelXp: s.nextLevelXp, xpToNextLevel: s.xpToNextLevel,
      streak: s.streak, longestStreak: s.longestStreak,
      streakFreezes: s.streakFreezes, usedFreezeDates: s.usedFreezeDates,
      stats,
    };
  };
  app.get("/api/achievements", requireAuth, (req, res) => {
    res.json(achievementsPayload(req.user));
  });
  app.post("/api/achievements/streak-freeze/use", requireAuth, (req, res) => {
    const s = userStats(req.user);
    if (s.streakFreezes < 1) {
      return res.status(409).json({ error: "You have no streak freezes available." });
    }
    const today = istDate();
    const yesterday = addDays(today, -1);
    const active = new Set([...s.activeDays, ...s.usedFreezeDates]);
    // A freeze protects yesterday if the streak is at risk (active the
    // day before, missed yesterday), otherwise today if yesterday was
    // active and today is not yet.
    let freezeDate = null;
    if (!active.has(yesterday) && active.has(addDays(today, -2))) freezeDate = yesterday;
    else if (!active.has(today) && active.has(yesterday)) freezeDate = today;
    if (!freezeDate) {
      return res.status(409).json({
        error: "Your streak is not at risk right now, so no freeze was used.",
      });
    }
    const store = perUserStore("achievements.json");
    const state = store[req.user.id] || { usedFreezeDates: [] };
    state.usedFreezeDates = [...new Set([...(state.usedFreezeDates || []), freezeDate])];
    store[req.user.id] = state;
    writeStore("achievements.json", store);
    res.json({ ok: true, freezeDate, ...achievementsPayload(req.user) });
  });

  /* ================= 9. certificates ================================== */
  const CERT_CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const newCertCode = () => {
    const pick = () => Array.from(randomBytes(4), (b) => CERT_CODE_CHARS[b % CERT_CODE_CHARS.length]).join("");
    return `SS-${pick()}-${pick()}`;
  };
  const allCertificates = () =>
    Object.values(perUserStore("certificates.json")).flatMap((v) => (Array.isArray(v) ? v : []));
  app.post("/api/certificates", requireAuth, (req, res) => {
    const type = cleanStr(req.body?.type, 20).toLowerCase();
    const title = cleanStr(req.body?.title, 200);
    const score = Number(req.body?.score);
    const total = Number(req.body?.total);
    if (!["mock", "daily"].includes(type)) {
      return res.status(400).json({ error: "type must be \"mock\" or \"daily\"." });
    }
    if (!title) return res.status(400).json({ error: "Title is required." });
    if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0 || score < 0 || score > total) {
      return res.status(400).json({ error: "score must be between 0 and total, and total must be positive." });
    }
    let code = newCertCode();
    const existing = new Set(allCertificates().map((c) => c.code));
    while (existing.has(code)) code = newCertCode();
    const certificate = {
      id: randomUUID(), code, type, title, score, total,
      percentage: Math.round((score / total) * 1000) / 10,
      name: req.user.name, classLevel: req.user.classLevel ?? null,
      userId: req.user.id, issuedAt: nowIso(),
    };
    const items = [certificate, ...userItems("certificates.json", req.user.id)].slice(0, 500);
    saveUserItems("certificates.json", req.user.id, items);
    res.status(201).json({ certificate, item: certificate });
  });
  app.get("/api/certificates", requireAuth, (req, res) => {
    const items = userItems("certificates.json", req.user.id);
    res.json({ items, certificates: items, total: items.length });
  });
  app.get("/api/certificates/verify/:code", requireAuth, (req, res) => {
    const code = cleanStr(req.params.code, 40).toUpperCase();
    const cert = allCertificates().find((c) => String(c.code).toUpperCase() === code);
    if (!cert) return res.status(404).json({ valid: false, error: "No certificate with that code." });
    const { userId, ...publicCert } = cert;
    res.json({ valid: true, certificate: publicCert });
  });

  /* ================= 10. parent view ================================== */
  const parentSummary = (user) => {
    const s = userStats(user);
    const stats = {
      attempts: s.attempts, correct: s.correct, accuracy: s.accuracy,
      assignmentsDone: s.assignmentsDone,
      focusMinutes: s.focusMinutes, focusSessions: s.focusSessions,
      plannerDone: s.plannerDone, certificates: s.certificates,
      xp: s.xp, level: s.level, streak: s.streak, longestStreak: s.longestStreak,
    };
    const who = user.classLevel ? `${user.name} (Class ${user.classLevel})` : user.name;
    const text = [
      `${who}'s Success Squad progress summary`,
      `Level ${s.level} · ${s.xp} XP · ${s.streak}-day streak (best ${s.longestStreak})`,
      `Practice: ${s.attempts} questions attempted, ${s.correct} correct (${s.accuracy}% accuracy)`,
      `Assignments completed: ${s.assignmentsDone} · Planner tasks done: ${s.plannerDone}`,
      `Focus study: ${s.focusMinutes} minutes in ${s.focusSessions} sessions`,
      `Certificates earned: ${s.certificates}`,
    ].join("\n");
    return {
      name: user.name, classLevel: user.classLevel ?? null,
      stats, text, generatedAt: nowIso(),
    };
  };
  app.get("/api/parent/summary", requireAuth, (req, res) => {
    res.json(parentSummary(req.user));
  });
  app.post("/api/parent/share-link", requireAuth, (req, res) => {
    const store = itemsStore("parent-shares.json");
    const token = randomBytes(24).toString("hex");
    const share = {
      token, userId: req.user.id,
      snapshot: parentSummary(req.user),
      createdAt: nowIso(),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    };
    // Prune expired shares while we are here.
    store.items = [share, ...store.items.filter((x) => Date.parse(x.expiresAt) > Date.now())].slice(0, 1000);
    writeStore("parent-shares.json", store);
    res.status(201).json({
      token, url: `/api/parent/shared/${token}`,
      createdAt: share.createdAt, expiresAt: share.expiresAt,
    });
  });
  // No auth by design: the unguessable token is the credential, the
  // payload is summary-only (no email/password), and it expires in 7 days.
  app.get("/api/parent/shared/:token", (req, res) => {
    const share = itemsStore("parent-shares.json").items
      .find((x) => x.token === String(req.params.token || ""));
    if (!share) return res.status(404).json({ error: "This share link is not valid." });
    if (Date.parse(share.expiresAt) <= Date.now()) {
      return res.status(410).json({ error: "This share link has expired. Ask for a new one." });
    }
    const liveUser = getUsers().find((u) => u.id === share.userId);
    const summary = liveUser ? parentSummary(liveUser) : share.snapshot;
    res.json({ ...summary, sharedAt: share.createdAt, expiresAt: share.expiresAt });
  });

  /* ================= 11. teacher doubt inbox ========================== */
  // Backward compatible with the legacy unauthenticated doubts endpoint:
  // unauthenticated POST {name,class,subject,question} still creates a
  // public legacy entry and unauthenticated GET still returns the legacy
  // array (legacy entries only — signed-in students' doubts are private).
  // Authenticated POST creates a doubt owned by the student; authenticated
  // GET returns that student's doubts. Teachers use /api/admin/doubts.
  const loadDoubts = () => {
    const store = readStore("doubts.json", []);
    return Array.isArray(store) ? store : [];
  };
  const doubtStatus = (d) => (d.answer || d.status === "answered" ? "answered" : "open");
  const publicDoubt = (d) => ({
    id: d.id, userId: d.userId || null, name: d.name || "Student",
    class: d.class ?? d.classLevel ?? null,
    classLevel: d.classLevel ?? d.class ?? null,
    subject: d.subject || "", question: d.question || "",
    status: doubtStatus(d),
    answer: d.answer || null,
    answeredBy: d.answeredBy || null, answeredByName: d.answeredByName || null,
    answeredAt: d.answeredAt || null,
    createdAt: d.createdAt || null,
  });
  app.get("/api/doubts", (req, res) => {
    if (req.headers.authorization) {
      return requireAuth(req, res, () => {
        const items = loadDoubts()
          .filter((d) => d.userId === req.user.id)
          .map(publicDoubt);
        res.json({ items, doubts: items, total: items.length });
      });
    }
    const legacy = loadDoubts().filter((d) => !d.userId).map((d) => ({
      id: d.id, name: d.name || "Student", class: d.class ?? d.classLevel ?? null,
      subject: d.subject || "", question: d.question || "",
      status: doubtStatus(d) === "answered" ? "Answered" : "Waiting for teacher review",
      ...(d.answer ? { answer: d.answer } : {}),
      createdAt: d.createdAt || null,
    }));
    res.json(legacy);
  });
  app.post("/api/doubts", (req, res) => {
    const create = (user) => {
      const question = cleanStr(req.body?.question, 1000);
      const subject = cleanStr(req.body?.subject, 80) || "General";
      if (!question) return res.status(400).json({ error: "Question is required." });
      if (!validSubject(res, subject)) return;
      const classLevel = parseClassLevel(
        req.body?.classLevel ?? req.body?.class, user?.classLevel ?? null);
      if (classLevel === undefined) {
        return res.status(400).json({ error: "Class must be between 1 and 10." });
      }
      const entry = {
        id: randomUUID(),
        userId: user?.id || null,
        name: user?.name || cleanStr(req.body?.name, 60) || "Student",
        class: classLevel, classLevel, subject, question,
        status: "open", answer: null,
        answeredBy: null, answeredByName: null, answeredAt: null,
        createdAt: nowIso(),
      };
      writeStore("doubts.json", [entry, ...loadDoubts()].slice(0, 2000));
      res.status(201).json(user ? { doubt: publicDoubt(entry), item: publicDoubt(entry) } : {
        ...publicDoubt(entry), status: "Waiting for teacher review",
      });
    };
    if (req.headers.authorization) return requireAuth(req, res, () => create(req.user));
    create(null);
  });
  app.get("/api/admin/doubts", teacherPlus, (req, res) => {
    let items = loadDoubts().map(publicDoubt);
    if (req.query.status) items = items.filter((d) => d.status === String(req.query.status));
    if (req.query.class) items = items.filter((d) => d.classLevel === Number(req.query.class));
    if (req.query.subject) {
      items = items.filter((d) => d.subject.toLowerCase() === String(req.query.subject).toLowerCase());
    }
    items.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.json({
      items, doubts: items, total: items.length,
      openCount: items.filter((d) => d.status === "open").length,
    });
  });
  app.post("/api/admin/doubts/:id/answer", teacherPlus, (req, res) => {
    const answer = cleanStr(req.body?.answer, 5000);
    if (!answer) return res.status(400).json({ error: "Answer is required." });
    const doubts = loadDoubts();
    const doubt = doubts.find((d) => d.id === req.params.id);
    if (!doubt) return res.status(404).json({ error: "Doubt not found." });
    doubt.answer = answer;
    doubt.status = "answered";
    doubt.answeredBy = req.user.id;
    doubt.answeredByName = req.user.name;
    doubt.answeredAt = nowIso();
    writeStore("doubts.json", doubts);
    res.json({ doubt: publicDoubt(doubt), item: publicDoubt(doubt) });
  });

  /* ================= 12. community polls ============================== */
  const publicPoll = (poll, userId) => {
    const votes = poll.votes && typeof poll.votes === "object" ? poll.votes : {};
    const counts = poll.options.map((_, i) =>
      Object.values(votes).filter((v) => v === i).length);
    const totalVotes = counts.reduce((a, b) => a + b, 0);
    return {
      id: poll.id, question: poll.question, classLevel: poll.classLevel ?? null,
      authorId: poll.authorId, authorName: poll.authorName,
      options: poll.options.map((text, i) => ({
        text, votes: counts[i],
        percentage: totalVotes ? Math.round((counts[i] / totalVotes) * 1000) / 10 : 0,
      })),
      totalVotes,
      myVote: userId in votes ? votes[userId] : null,
      createdAt: poll.createdAt,
    };
  };
  app.post("/api/community/polls", requireAuth, (req, res) => {
    const question = cleanStr(req.body?.question, 300);
    const rawOptions = Array.isArray(req.body?.options) ? req.body.options : [];
    const options = rawOptions.map((o) => cleanStr(o, 120)).filter(Boolean);
    const classLevel = parseClassLevel(req.body?.classLevel ?? req.body?.class, null);
    if (!question) return res.status(400).json({ error: "Question is required." });
    if (options.length < 2 || options.length > 4) {
      return res.status(400).json({ error: "Provide 2 to 4 options." });
    }
    if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
      return res.status(400).json({ error: "Options must be different from each other." });
    }
    if (classLevel === undefined) {
      return res.status(400).json({ error: "Class must be between 1 and 10." });
    }
    const store = itemsStore("polls.json");
    const poll = {
      id: randomUUID(), question, options, classLevel, votes: {},
      authorId: req.user.id, authorName: req.user.name, createdAt: nowIso(),
    };
    store.items = [poll, ...store.items].slice(0, 500);
    writeStore("polls.json", store);
    res.status(201).json({ poll: publicPoll(poll, req.user.id), item: publicPoll(poll, req.user.id) });
  });
  app.get("/api/community/polls", requireAuth, (req, res) => {
    let polls = itemsStore("polls.json").items;
    if (req.query.class) polls = polls.filter((p) => p.classLevel === Number(req.query.class));
    const items = polls.map((p) => publicPoll(p, req.user.id));
    res.json({ items, polls: items, total: items.length });
  });
  app.post("/api/community/polls/:id/vote", requireAuth, (req, res) => {
    const optionIndex = Number(req.body?.optionIndex);
    const store = itemsStore("polls.json");
    const poll = store.items.find((p) => p.id === req.params.id);
    if (!poll) return res.status(404).json({ error: "Poll not found." });
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= poll.options.length) {
      return res.status(400).json({ error: "optionIndex is out of range." });
    }
    if (!poll.votes || typeof poll.votes !== "object") poll.votes = {};
    poll.votes[req.user.id] = optionIndex; // one vote per user, changeable
    writeStore("polls.json", store);
    res.json({ poll: publicPoll(poll, req.user.id), item: publicPoll(poll, req.user.id) });
  });

  /* ================= 13. events / calendar ============================ */
  app.get("/api/events", (req, res) => {
    let items = [...itemsStore("events.json").items];
    if (req.query.class) {
      const cls = Number(req.query.class);
      items = items.filter((e) => e.classLevel == null || e.classLevel === cls);
    }
    if (String(req.query.upcoming) === "true" || String(req.query.upcoming) === "1") {
      const today = istDate();
      items = items.filter((e) => String(e.date).slice(0, 10) >= today);
    }
    items.sort((a, b) => String(a.date).localeCompare(String(b.date)));
    res.json({ items, events: items, total: items.length });
  });
  app.post("/api/admin/events", teacherPlus, (req, res) => {
    const title = cleanStr(req.body?.title, 200);
    const description = cleanStr(req.body?.description, 2000);
    const rawDate = cleanStr(req.body?.date, 40);
    const classLevel = parseClassLevel(req.body?.classLevel ?? req.body?.class, null);
    if (!title) return res.status(400).json({ error: "Title is required." });
    let date = null;
    if (isValidDateStr(rawDate)) date = rawDate;
    else if (rawDate && !Number.isNaN(Date.parse(rawDate))) date = new Date(rawDate).toISOString();
    if (!date) return res.status(400).json({ error: "A valid date is required (YYYY-MM-DD)." });
    if (classLevel === undefined) {
      return res.status(400).json({ error: "Class must be between 1 and 10." });
    }
    const store = itemsStore("events.json");
    const event = {
      id: randomUUID(), title, date, description, classLevel,
      authorId: req.user.id, authorName: req.user.name, createdAt: nowIso(),
    };
    store.items = [event, ...store.items].slice(0, 1000);
    writeStore("events.json", store);
    res.status(201).json({ event, item: event });
  });
  app.delete("/api/admin/events/:id", teacherPlus, (req, res) => {
    const store = itemsStore("events.json");
    const next = store.items.filter((e) => e.id !== req.params.id);
    if (next.length === store.items.length) return res.status(404).json({ error: "Event not found." });
    store.items = next;
    writeStore("events.json", store);
    res.json({ ok: true, total: next.length });
  });

  /* ================= 14. offline packs ================================ */
  // Wave 10: packs are real downloadable bundles, not just a manifest.
  // GET /api/offline-packs?class=&subject=  -> pack list with counts
  // GET /api/offline-pack?class=&subject=   -> full bundle JSON the app
  //   saves on-device (notes, flashcards, questions, formulas in full;
  //   books + first 25 papers as reader/download links, honestly labelled).
  const SUBJECT_ALIASES = {
    "Computer Science": "Computational Thinking and Artificial Intelligence",
    "Environmental Studies": "EVS",
  };
  const canonicalSubject = (subject) => SUBJECT_ALIASES[cleanStr(subject, 80)] || cleanStr(subject, 80);
  const loadNotes = () => {
    try {
      const parsed = JSON.parse(readFileSync(path.join(appDataDir, "chapter-notes.json"), "utf8"));
      return (parsed.notes || []).filter((n) => notExcluded(n.subject) && notExcluded(n.title));
    } catch { return []; }
  };
  const offlineSources = () => ({
    books: typeof ctx.loadBooks === "function" ? ctx.loadBooks().books : loadContent("books.json"),
    papers: typeof ctx.loadPapers === "function" ? ctx.loadPapers().papers : loadContent("papers-seed.json"),
    questions: Array.isArray(ctx.questions) ? ctx.questions : [],
    notes: loadNotes(),
    formulas: formulas.filter((f) => notExcluded(f.subject) && notExcluded(f.name)),
  });
  const inPack = (item, classLevel, subject) =>
    Number(item.class ?? item.classLevel) === classLevel
    && canonicalSubject(item.subject) === subject;
  const readerUrls = (url) => ({
    downloadUrl: `/api/reader/download?url=${encodeURIComponent(url)}`,
    readerUrl: `/api/reader/info?url=${encodeURIComponent(url)}`,
  });

  app.get("/api/offline-packs", (req, res) => {
    const src = offlineSources();
    const packs = new Map();
    const packFor = (cls, subject) => {
      const classLevel = Number(cls);
      if (!Number.isInteger(classLevel) || classLevel < 1 || classLevel > 10) return null;
      const cleanSubject = canonicalSubject(subject) || "General";
      if (!notExcluded(cleanSubject)) return null;
      const key = `${classLevel}|${cleanSubject}`;
      if (!packs.has(key)) {
        packs.set(key, {
          id: `class-${classLevel}-${cleanSubject.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: `Class ${classLevel} ${cleanSubject} pack`,
          class: classLevel, classLevel, subject: cleanSubject,
          counts: { books: 0, papers: 0, questions: 0, notes: 0, flashcards: 0, formulas: 0, total: 0 },
          manifest: { books: [], papers: [], questionsUrl: null, notesUrl: null, flashcardsUrl: null, formulasUrl: null, bundleUrl: null, papersTruncated: false },
        });
      }
      return packs.get(key);
    };
    for (const b of src.books) {
      const pack = packFor(b.class ?? b.classLevel, b.subject);
      if (!pack) continue;
      pack.counts.books++;
      const url = b.url || b.pdfUrl || b.readUrl || b.link || b.sourceUrl || "";
      if (url) pack.manifest.books.push({ id: b.id ?? null, title: b.title || "Untitled book", url, ...readerUrls(url) });
    }
    for (const paper of src.papers) {
      const pack = packFor(paper.class ?? paper.classLevel, paper.subject);
      if (!pack) continue;
      pack.counts.papers++;
      if (paper.url && pack.manifest.papers.length < 25) {
        pack.manifest.papers.push({ title: paper.title || "Untitled paper", year: paper.year || "", url: paper.url, ...readerUrls(paper.url) });
      }
    }
    for (const q of src.questions) {
      const pack = packFor(q.class ?? q.classLevel, q.subject);
      if (pack) pack.counts.questions++;
    }
    for (const n of src.notes) {
      const pack = packFor(n.class, n.subject);
      if (!pack) continue;
      pack.counts.notes++;
      pack.counts.flashcards += (n.flashcards || []).length;
    }
    for (const f of src.formulas) {
      const pack = packFor(f.class ?? f.classLevel, f.subject);
      if (pack) pack.counts.formulas++;
    }
    // Only real curriculum slots become packs (65 = slots with books/notes).
    // Paper-only subjects from the index (regional languages, General, ...)
    // stay in the Papers library, not as empty study packs.
    let items = [...packs.values()].filter((pack) => pack.counts.books > 0 || pack.counts.notes > 0);
    for (const pack of items) {
      const c = pack.counts;
      c.total = c.books + c.papers + c.questions + c.notes + c.flashcards + c.formulas;
      pack.items = c.total;
      pack.description = `${c.notes} chapter notes, ${c.flashcards} flashcards, ${c.questions} questions, ${c.formulas} formulas, ${c.books} books and ${c.papers} papers. Notes, flashcards, questions and formulas save on this device; books and papers stay as download links.`;
      pack.manifest.papersTruncated = c.papers > pack.manifest.papers.length;
      const q = `class=${pack.classLevel}&subject=${encodeURIComponent(pack.subject)}`;
      pack.manifest.questionsUrl = `/api/questions?${q}&per=100`;
      pack.manifest.notesUrl = `/api/chapter-notes?${q}`;
      pack.manifest.flashcardsUrl = `/api/flashcards?${q}`;
      pack.manifest.formulasUrl = `/api/formulas?${q}`;
      pack.manifest.bundleUrl = `/api/offline-pack?${q}`;
    }
    if (req.query.class) items = items.filter((pack) => pack.classLevel === Number(req.query.class));
    if (req.query.subject) {
      const wanted = canonicalSubject(req.query.subject).toLowerCase();
      items = items.filter((pack) => pack.subject.toLowerCase() === wanted);
    }
    items.sort((a, b) => a.classLevel - b.classLevel || a.subject.localeCompare(b.subject));
    res.json({ items, packs: items, total: items.length });
  });

  app.get("/api/offline-pack", (req, res) => {
    const classLevel = Number(req.query.class);
    const subject = canonicalSubject(req.query.subject);
    if (!Number.isInteger(classLevel) || classLevel < 1 || classLevel > 10 || !subject || !notExcluded(subject)) {
      return res.status(400).json({ error: "Give a class from 1 to 10 and a subject." });
    }
    const src = offlineSources();
    const notes = src.notes.filter((n) => inPack(n, classLevel, subject));
    const questions = src.questions.filter((q) => inPack(q, classLevel, subject));
    const packFormulas = src.formulas.filter((f) => inPack(f, classLevel, subject));
    const books = src.books.filter((b) => inPack(b, classLevel, subject)).map((b) => {
      const url = b.url || b.pdfUrl || b.readUrl || b.link || b.sourceUrl || "";
      return { id: b.id ?? null, title: b.title || "Untitled book", url, ...(url ? readerUrls(url) : {}) };
    });
    const allPapers = src.papers.filter((paper) => inPack(paper, classLevel, subject));
    const papers = allPapers.slice(0, 25).map((paper) => ({
      title: paper.title || "Untitled paper", year: paper.year || "", url: paper.url || "",
      ...(paper.url ? readerUrls(paper.url) : {}),
    }));
    if (!notes.length && !books.length) {
      return res.status(404).json({ error: `No offline pack for Class ${classLevel} ${subject} yet.` });
    }
    const flashcards = notes.flatMap((n) => n.flashcards || []);
    res.json({
      id: `class-${classLevel}-${subject.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      title: `Class ${classLevel} ${subject} pack`,
      class: classLevel, classLevel, subject,
      generatedAt: nowIso(),
      counts: {
        books: books.length, papers: allPapers.length, papersIncluded: papers.length,
        questions: questions.length, notes: notes.length,
        flashcards: flashcards.length, formulas: packFormulas.length,
        total: books.length + allPapers.length + questions.length + notes.length + flashcards.length + packFormulas.length,
      },
      savedInFull: ["notes", "flashcards", "questions", "formulas"],
      linksOnly: ["books", "papers"],
      notes, flashcards, questions, formulas: packFormulas, books, papers,
      papersTruncated: allPapers.length > papers.length,
    });
  });

  /* ================= 15. data export ================================== */
  app.get("/api/me/export", requireAuth, (req, res) => {
    const profile = { ...publicUser(req.user) };
    delete profile.passHash;
    delete profile.salt;
    const payload = {
      exportedAt: nowIso(),
      profile,
      progress: userItems("progress.json", req.user.id),
      bookmarks: userItems("bookmarks.json", req.user.id),
      notes: userItems("notes.json", req.user.id),
      planner: userItems("planner.json", req.user.id),
      focus: userItems("focus.json", req.user.id),
      certificates: userItems("certificates.json", req.user.id),
      achievements: achievementsPayload(req.user),
    };
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=\"success-squad-my-data.json\"");
    res.send(JSON.stringify(payload, null, 1));
  });

  /* ================= 16. help / FAQ =================================== */
  app.get("/api/help", (req, res) => {
    const settings = readStore("settings.json", {}) || {};
    const supportEmail = cleanStr(settings.supportEmail, 200) || null;
    const supportPhone = cleanStr(settings.supportPhone, 40) || null;
    res.json({
      faq: FAQ, items: FAQ,
      supportContact: { email: supportEmail, phone: supportPhone },
      supportEmail, supportPhone,
      ...(supportEmail || supportPhone ? {} : {
        note: "Support contact details have not been set by the admin yet.",
      }),
    });
  });

  return {
    counts: { formulas: formulas.length, words: words.length, elements: ELEMENTS.length, geoQuestions: GEO_BANK.length },
  };
}
