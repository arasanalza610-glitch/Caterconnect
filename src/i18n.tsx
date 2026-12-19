import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { LABELS, TA } from "./i18n.ta";

// Three ways to read heartyhands.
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

// A string that carries a number or a name needs a pattern instead of a fixed
// entry. `label` works the same way: keep the English word in the mixed mode.
type Pattern = { re: RegExp; ta: (m: RegExpMatchArray) => string; label?: boolean };

// One entry per English string the app shows.
type Entry = { ta: string; label?: boolean };

// One entry per English string the app shows, plus the list of short interface
// words that the mixed mode keeps in English. The sheet lives in i18n.ta.ts.
const DICT: Record<string, Entry> = {};
for (const [en, ta] of Object.entries(TA)) DICT[en] = { ta, label: LABELS[en] === true };

const TA_WEEKDAY: Record<string, string> = {
  Sunday: "ஞாயிறு",
  Monday: "திங்கள்",
  Tuesday: "செவ்வாய்",
  Wednesday: "புதன்",
  Thursday: "வியாழன்",
  Friday: "வெள்ளி",
  Saturday: "சனி",
};

const TA_MONTH: Record<string, string> = {
  Jan: "ஜன",
  Feb: "பிப்",
  Mar: "மார்",
  Apr: "ஏப்",
  May: "மே",
  Jun: "ஜூன்",
  Jul: "ஜூலை",
  Aug: "ஆக",
  Sep: "செப்",
  Oct: "அக்",
  Nov: "நவ",
  Dec: "டிச",
};

const PATTERNS: Pattern[] = [
  // Numbers inside a sentence need a pattern; the rest of the wording is fixed.
  {
    re: /^(\d+) minutes? ago$/,
    ta: (m) => (m[1] === "1" ? "1 நிமிஷத்துக்கு முன்னாடி" : `${m[1]} நிமிஷங்களுக்கு முன்னாடி`),
    label: true,
  },
  {
    re: /^(\d+) hours? ago$/,
    ta: (m) => (m[1] === "1" ? "1 மணி நேரத்துக்கு முன்னாடி" : `${m[1]} மணி நேரங்களுக்கு முன்னாடி`),
    label: true,
  },
  {
    re: /^(\d+) days? ago$/,
    ta: (m) => (m[1] === "1" ? "1 நாளுக்கு முன்னாடி" : `${m[1]} நாட்களுக்கு முன்னாடி`),
    label: true,
  },
  {
    re: /^(\d+) (worker|workers) on the site\.$/,
    ta: (m) => `${m[1]} வேலையாள் தளத்தில் இருக்காங்க.`,
  },
  {
    re: /^(\d+) (service point|service points) open\.$/,
    ta: (m) => `${m[1]} வேலை இடம் திறந்திருக்கு.`,
  },
  { re: /^(\d+) people needed$/i, ta: (m) => `${m[1]} ஆட்கள் தேவை` },
  { re: /^(\d+) people to cook for$/i, ta: (m) => `${m[1]} பேருக்கு சமைக்கணும்` },
  { re: /^Food: (.+)$/i, ta: (m) => `சாப்பாடு: ${m[1]}` },
  { re: /^Signed in as (.+)\.$/, ta: (m) => `உள்நுழைந்தவர் ${m[1]}.` },
  { re: /^Posted by (.+?) · up for (\d+) days?$/i, ta: (m) => `எழுதியவர் ${m[1]} · ${m[2]} நாள் இருக்கும்` },
  { re: /^(\d+) new notifications?$/i, ta: (m) => `${m[1]} புதிய அறிவிப்பு` },
  { re: /^(\d+) (star|stars)$/i, ta: (m) => `${m[1]} நட்சத்திரம்` },
  // The key sheet names the agent, so the sentence is a pattern.
  {
    re: /^(.+) can take this work\. With the key he can lock the post, and other agents will stop coming for it\.$/,
    ta: (m) => `${m[1]} உங்க வேலையை எடுக்கலாம். கீ கொடுத்தா அவங்க அந்த வேலையை lock பண்ணுவாங்க, vera agent-கள் அதே வேலைக்கு வரமாட்டாங்க.`,
  },
  {
    re: /^Already claimed by (.+)$/,
    ta: (m) => `ஏற்கனவே ${m[1]} எடுத்துட்டாங்க`,
  },
  // The work card carries a name, a number and a count, so each of those is a pattern.
  {
    re: /^Posted by (.+) · up for (\d+) days?$/,
    ta: (m) => `${m[1]} எழுதியது · ${m[2]} நாள் இருக்கும்`,
  },
  { re: /^(\d+) people to cook for$/, ta: (m) => `${m[1]} பேருக்கு சமைக்கணும்` },
  { re: /^(\d+) people needed$/, ta: (m) => `${m[1]} ஆட்கள் தேவை` },
  { re: /^(\d+) people$/, ta: (m) => `${m[1]} பேர்` },
  { re: /^Contact: (.+)$/, ta: (m) => `தொடர்பு: ${m[1]}` },
  { re: /^Call (.+)$/, ta: (m) => `கூப்பிடு ${m[1]}` },
  { re: /^Food: (.+)$/, ta: (m) => `சாப்பாடு: ${m[1]}` },
  { re: /^Note: (.+)$/, ta: (m) => `குறிப்பு: ${m[1]}` },
  // A date and a count read as one string, so each needs its own pattern.
  {
    re: /^(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), (\d+) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{4})( · (today|tomorrow))?$/,
    ta: (m) =>
      `${TA_WEEKDAY[m[1]]}, ${m[2]} ${TA_MONTH[m[3]]} ${m[4]}` +
      (m[5] ? (m[6] === "today" ? " · இன்னைக்கு" : " · நாளைக்கு") : ""),
  },
  { re: /^(\d+) of (\d+) confirmed$/, ta: (m) => `${m[2]}-ல ${m[1]} பேர் உறுதி` },
  { re: /^(\d+) said they will come$/, ta: (m) => `${m[1]} பேர் வருவதா சொல்லியிருக்காங்க` },
  { re: /^· (\d+) said they will come$/, ta: (m) => `· ${m[1]} பேர் வருவதா சொல்லியிருக்காங்க` },
  { re: /^New work in your district$/, ta: () => `உங்க பகுதியில புது வேலை` },
  { re: /^(.+) posted (.+) on (.+)$/, ta: (m) => `${m[1]} ${m[2]}-ஐ ${m[3]}-ல போட்டாங்க` },
  { re: /^₹([\d,]+) per person · Total ₹([\d,]+)$/, ta: (m) => `ஒருத்தருக்கு ₹${m[1]} · மொத்தம் ₹${m[2]}` },
  { re: /^₹([\d,]+) per person$/, ta: (m) => `ஒருத்தருக்கு ₹${m[1]}` },
  {
    re: /^Your pay ₹([\d,]+) · (\d+) people for this event$/,
    ta: (m) => `உங்களுக்கு ₹${m[1]} · இந்த வேலைக்கு ${m[2]} பேர்`,
  },
  { re: /^(\d+) yrs$/, ta: (m) => `${m[1]} வயது` },
];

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
  // The observer hands text nodes straight here, so the data-no-i18n mark is
  // read from the ancestors here too, not only in translateTree.
  if (node.parentElement && node.parentElement.closest("[data-no-i18n]")) return;
  const cur = node.nodeValue ?? "";
  const rec = textRecs.get(node);
  const src = rec && cur === rec.out ? rec.src : cur;
  const out = translateString(src, lang);
  textRecs.set(node, { src, out });
  if (out !== cur) node.nodeValue = out;
}

function translateAttrs(el: Element, lang: Lang) {
  if (el.closest("[data-no-i18n]")) return;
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
  // A subtree marked data-no-i18n stays exactly as it was written, including the
  // nodes React adds into it later: the mark is read from the nearest ancestor.
  if (root.nodeType === Node.TEXT_NODE) {
    const p = (root as Text).parentElement;
    if (p && p.closest("[data-no-i18n]")) return;
    translateText(root as Text, lang);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (SKIP_TAGS.has(el.tagName.toUpperCase())) return;
  if (el.closest("[data-no-i18n]")) return;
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
