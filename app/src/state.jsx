import { createContext, useContext, useEffect, useState } from "react";
import { api } from "./lib/api.js";

/* Shared app state: language, theme, class. Persisted to localStorage.
   SSR-safe guards so renderToString works without a browser. */
const SquadCtx = createContext(null);
export const useSquad = () => useContext(SquadCtx);

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

export const T = {
  en: {
    tag: "Free CBSE learning, Classes 1 to 10",
    heroA: "PADHAI,", heroB: "FULL POWER.",
    heroSub: "Every CBSE subject, in Hindi and English. Pick your class, pick your colour, start learning. Nothing to pay, ever.",
    pickClass: "Pick your class colour",
    classWord: "Class",
    learn: "Learn", practice: "Practice", mock: "Mock test", papers: "Sample papers",
    games: "Games", tutor: "AI Tutor", doubts: "Doubt Centre", teacher: "Teacher",
    home: "Home", find: "Find a page", start: "Start learning",
    questions: "questions", papersIndexed: "papers inside", forever: "forever",
    menu: "Menu", close: "Close",
  },
  hi: {
    tag: "मुफ़्त CBSE पढ़ाई, कक्षा 1 से 10",
    heroA: "पढ़ाई,", heroB: "फुल पावर।",
    heroSub: "हर CBSE विषय, हिंदी और English में। अपनी कक्षा चुनो, अपना रंग चुनो, पढ़ना शुरू करो। कोई शुल्क नहीं, कभी नहीं।",
    pickClass: "अपनी कक्षा का रंग चुनो",
    classWord: "कक्षा",
    learn: "सीखें", practice: "अभ्यास", mock: "मॉक टेस्ट", papers: "सैंपल पेपर",
    games: "खेल", tutor: "AI ट्यूटर", doubts: "संदेह केंद्र", teacher: "शिक्षक",
    home: "होम", find: "पेज खोजें", start: "पढ़ना शुरू करें",
    questions: "प्रश्न", papersIndexed: "पेपर अंदर", forever: "हमेशा",
    menu: "मेनू", close: "बंद करें",
  },
};

export function SquadProvider({ children }) {
  const [lang, setLang] = useState(() => store.get("squad-lang") || "en");
  const [dark, setDark] = useState(() => store.get("squad-theme") === "squadnight");
  const [cls, setCls] = useState(() => Number(store.get("squad-class") || 6));
  const [subjects, setSubjects] = useState([]);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "squadnight" : "squad";
    store.set("squad-theme", dark ? "squadnight" : "squad");
  }, [dark]);
  useEffect(() => {
    store.set("squad-lang", lang);
    document.documentElement.lang = lang === "hi" ? "hi" : "en";
  }, [lang]);
  useEffect(() => { store.set("squad-class", String(cls)); }, [cls]);
  useEffect(() => {
    // Excluded subject guard (blueprint): never render it, whatever the API says.
    api(`/api/subjects?class=${cls}`).then((d) => setSubjects((d.subjects || []).filter((s) => !/sanskrit|संस्कृत/i.test(s)))).catch(() => {});
  }, [cls]);

  return (
    <SquadCtx.Provider value={{ lang, setLang, dark, setDark, cls, setCls, subjects, t: T[lang] }}>
      {children}
    </SquadCtx.Provider>
  );
}
