import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";

// Three ways to read CaterConnect.
//   ta  - Tamil only
//   en  - English only
//   mix - short interface words (nav labels, buttons, chips) stay English,
//         anything that reads like a sentence or an instruction is Tamil.
export type Lang = "ta" | "en" | "mix";

export const LANG_LABEL: Record<Lang, string> = {
  ta: "தமிழ்",
  en: "English",
  mix: "தமிழ் & English",
};

// One entry per English string the app shows. `label` marks a short interface
// word, which is the only thing the mixed mode keeps in English.
type Entry = { ta: string; label?: boolean };

// A string that carries a number or a name needs a pattern instead of a fixed
// entry. `label` works the same way: keep the English word in the mixed mode.
type Pattern = { re: RegExp; ta: (m: RegExpMatchArray) => string; label?: boolean };

const DICT: Record<string, Entry> = {
  // Shell
  CaterConnect: { ta: "CaterConnect", label: true },
  Home: { ta: "முகப்பு", label: true },
  Posts: { ta: "பதிவுகள்", label: true },
  Messages: { ta: "செய்திகள்", label: true },
  Settings: { ta: "அமைப்புகள்", label: true },
  Profile: { ta: "சுயவிவரம்", label: true },
  Search: { ta: "தேடல்", label: true },
  Notifications: { ta: "அறிவிப்புகள்", label: true },
  Work: { ta: "வேலை", label: true },
  Business: { ta: "கடை", label: true },
  Admin: { ta: "நிர்வாகம்", label: true },
  Groups: { ta: "குழுக்கள்", label: true },
  Points: { ta: "புள்ளிகள்", label: true },
  Back: { ta: "பின்", label: true },
  Cancel: { ta: "ரத்து", label: true },
  Save: { ta: "சேமி", label: true },
  Add: { ta: "சேர்", label: true },
  Delete: { ta: "நீக்கு", label: true },
  Close: { ta: "மூடு", label: true },
  Send: { ta: "அனுப்பு", label: true },
  Edit: { ta: "திருத்து", label: true },
  Next: { ta: "அடுத்து", label: true },
  Done: { ta: "முடிந்தது", label: true },
  Continue: { ta: "தொடரவும்", label: true },
  Call: { ta: "கூப்பிடு", label: true },
  Message: { ta: "செய்தி", label: true },

  // Sign in and sign up
  "Log in": { ta: "உள்நுழை", label: true },
  "Log out": { ta: "வெளியேறு", label: true },
  "Create an account": { ta: "புது கணக்கு", label: true },
  "Create account": { ta: "கணக்கை உருவாக்கு", label: true },
  Email: { ta: "மின்னஞ்சல்", label: true },
  Password: { ta: "கடவுச்சொல்", label: true },
  "Your name": { ta: "உங்கள் பெயர்", label: true },
  "Catering customers, catering contractors and catering workers, district by district.": {
    ta: "சமையல் வாடிக்கையாளர்கள், ஒப்பந்ததாரர்கள், வேலையாட்கள் - மாவட்டம் வாரியாக.",
  },
  "Already have an account? Log in": { ta: "ஏற்கனவே கணக்கு இருக்கா? உள்நுழை" },
  "New here? Create an account": { ta: "புதுசா? கணக்கு உருவாக்கு" },

  // Roles
  Roles: { ta: "பாத்திரங்கள்", label: true },
  "+ Add a role": { ta: "+ பாத்திரம் சேர்", label: true },
  "Add a role": { ta: "பாத்திரம் சேர்" },
  Customer: { ta: "வாடிக்கையாளர்", label: true },
  Worker: { ta: "வேலையாள்", label: true },
  Agent: { ta: "முகவர்", label: true },
  Incharge: { ta: "பொறுப்பாளர்", label: true },
  "Customer · current": { ta: "வாடிக்கையாளர் · தற்போதைய", label: true },

  // Settings
  Language: { ta: "மொழி", label: true },
  "Which language should CaterConnect use? This is remembered for your account.": {
    ta: "CaterConnect எந்த மொழியில் இருக்கணும்? இது உங்க கணக்குக்கு நினைவில் இருக்கும்.",
  },
  "Message owner": { ta: "உரிமையாளருக்கு செய்தி" },
  "Install app": { ta: "செயலியை நிறுவு" },
  "Turn alerts on": { ta: "அறிவிப்பை ஆன் செய்" },
  "Turn alerts off": { ta: "அறிவிப்பை ஆஃப் செய்" },
  Working: { ta: "வேலை நடக்குது…" },
  "Working…": { ta: "வேலை நடக்குது…" },

  // Home
  "Who is who": { ta: "யார் யார்" },
  "The agents who take catering work, and the incharges who run the workers.": {
    ta: "சமையல் வேலையை எடுக்கிற முகவர்கள், வேலையாட்களை நடத்துற பொறுப்பாளர்கள்.",
  },
  "Showing every district.": { ta: "எல்லா மாவட்டமும் காட்டுது." },
  Agents: { ta: "முகவர்கள்", label: true },
  Incharges: { ta: "பொறுப்பாளர்கள்", label: true },
  "Customer posts": { ta: "வாடிக்கையாளர் பதிவுகள்", label: true },
  "My details": { ta: "என் விவரங்கள்" },
  "Edit profile": { ta: "சுயவிவரம் திருத்து" },
};

const PATTERNS: Pattern[] = [];

const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const SKIP_TAGS = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "CODE", "SVG"]);

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

function lookup(core: string, lang: Lang): string | null {
  if (lang === "en") return null;
  const key = norm(core);
  if (!key) return null;
  const entry = DICT[key];
  if (entry) {
    if (lang === "mix" && entry.label) return null;
    return entry.ta;
  }
  for (const p of PATTERNS) {
    const m = key.match(p.re);
    if (!m) continue;
    if (lang === "mix" && p.label) return null;
    return p.ta(m);
  }
  return null;
}

// Keeps the spaces around a string, so JSX layout does not change.
function translateString(src: string, lang: Lang): string {
  const lead = src.match(/^\s*/)?.[0] ?? "";
  const trail = src.match(/\s*$/)?.[0] ?? "";
  const core = src.slice(lead.length, src.length - trail.length);
  if (!core) return src;
  const hit = lookup(core, lang);
  return hit === null ? src : lead + hit + trail;
}

type Rec = { src: string; out: string };
const textRecs = new WeakMap<Text, Rec>();
const attrRecs = new WeakMap<Element, Map<string, Rec>>();

function translateText(node: Text, lang: Lang) {
  const cur = node.nodeValue ?? "";
  const rec = textRecs.get(node);
  const src = rec && cur === rec.out ? rec.src : cur;
  const out = translateString(src, lang);
  textRecs.set(node, { src, out });
  if (out !== cur) node.nodeValue = out;
}

function translateAttrs(el: Element, lang: Lang) {
  let map = attrRecs.get(el);
  if (!map) {
    map = new Map();
    attrRecs.set(el, map);
  }
  for (const name of ATTRS) {
    const cur = el.getAttribute(name);
    if (cur === null || !cur.trim()) continue;
    const rec = map.get(name);
    const src = rec && cur === rec.out ? rec.src : cur;
    const out = translateString(src, lang);
    map.set(name, { src, out });
    if (out !== cur) el.setAttribute(name, out);
  }
}

function translateTree(root: Node, lang: Lang) {
  if (root.nodeType === Node.TEXT_NODE) {
    translateText(root as Text, lang);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (SKIP_TAGS.has(el.tagName.toUpperCase())) return;
  if (el.hasAttribute("data-no-i18n")) return;
  translateAttrs(el, lang);
  const kids = el.childNodes;
  for (let i = 0; i < kids.length; i++) translateTree(kids[i], lang);
}

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({
  lang: "ta",
  setLang: () => {},
});

export const useLang = () => useContext(Ctx);

const STORE_KEY = "cc-lang";

export function readLang(): Lang {
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved === "ta" || saved === "en" || saved === "mix") return saved;
  } catch {
    // private mode: fall through to the default
  }
  return "ta";
}

// Translates the whole page and keeps doing it as React renders. Each node
// remembers the English it started from, so switching language always works
// from the original text and never from a half-translated string.
export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(readLang);
  const langRef = useRef<Lang>(lang);
  langRef.current = lang;
  const uidRef = useRef<string | undefined>(undefined);

  // The choice belongs to the account, so it is read from the profile as soon
  // as someone is signed in, and the copy on this device follows it.
  useEffect(() => {
    let alive = true;
    const apply = (session: { user?: { id: string } } | null) => {
      const id = session?.user?.id;
      uidRef.current = id;
      if (!id) return;
      void supabase
        .from("profiles")
        .select("language")
        .eq("id", id)
        .maybeSingle()
        .then(({ data }) => {
          const saved = (data as { language?: string | null } | null)?.language;
          if (!alive) return;
          if (saved === "ta" || saved === "en" || saved === "mix") {
            try {
              localStorage.setItem(STORE_KEY, saved);
            } catch {
              // private mode: the profile still holds it
            }
            if (saved !== langRef.current) setLangState(saved);
          }
        });
    };
    void supabase.auth.getSession().then(({ data }) => apply(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => apply(session));
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "en" ? "en" : "ta";
    if (document.body) translateTree(document.body, lang);
  }, [lang]);

  useEffect(() => {
    let frame = 0;
    const run = (records: MutationRecord[]) => {
      for (const r of records) {
        if (r.type === "characterData" && r.target.nodeType === Node.TEXT_NODE) {
          translateText(r.target as Text, lang);
        } else if (r.type === "attributes" && r.target.nodeType === Node.ELEMENT_NODE) {
          translateAttrs(r.target as Element, lang);
        } else {
          r.addedNodes.forEach((n) => translateTree(n, lang));
        }
      }
    };
    const pending: MutationRecord[] = [];
    const observer = new MutationObserver((records) => {
      pending.push(...records);
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const batch = pending.splice(0, pending.length);
        if (batch.length) run(batch);
      });
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORE_KEY, next);
    } catch {
      // private mode: the account copy still remembers it
    }
    const id = uidRef.current;
    if (id) void supabase.from("profiles").update({ language: next }).eq("id", id);
  }, []);

  return <Ctx.Provider value={{ lang, setLang }}>{children}</Ctx.Provider>;
}
