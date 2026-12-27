// A small guide that greets a person once per role and says what that role is for.
// It is drawn in SVG and animated with CSS, so it costs a few hundred bytes and no
// video. It speaks with the phone's own voice: Tamil when the app is in Tamil, and
// English when the phone has no Tamil voice.
import { useEffect, useRef, useState } from "react";
import type { Role } from "./types";

type Line = { en: string; ta: string };

const LINES: Record<string, Line> = {
  customer: {
    en: "Use the Post button at the bottom to tell us what function you have at home and what you need. The agents in your area will see your post, call you and confirm your order. Any doubt or anything you need, go to Settings and message the owner.",
    ta: "கீழே இருக்கும் Post பொத்தானை தட்டி, வீட்டில் என்ன விசேஷம், உங்களுக்கு என்ன தேவைன்னு சொல்லுங்க. உங்க ஏரியாவுல இருக்கிற ஏஜென்ட்ஸ் உங்க போஸ்ட்டை பார்த்து, கூப்பிட்டு, ஆர்டரை உறுதி பண்ணுவாங்க. எந்த சந்தேகம் இருந்தாலும், உங்களுக்கு ஏதாவது தேவைப்பட்டால், Settings-க்கு போய் owner-க்கு மெசேஜ் அனுப்புங்க.",
  },
  owner: {
    en: "When a customer posts, message them. The key option is right next to the message box. Ask them for the key and take it — with the key you can lock their post. Once you lock it, other agents cannot see it and cannot contact the customer. Do not forget to take the key. Any doubt or anything you need, go to Settings and message the owner.",
    ta: "கஸ்டமர் போஸ்ட் போட்டா, அவங்களுக்கு மெசேஜ் அனுப்புங்க. மெசேஜ் பாக்ஸ் பக்கத்துலயே Key ஆப்ஷன் இருக்கு. அவங்ககிட்ட key கேட்டு வாங்குங்க — key இருந்தா தான் அவங்க போஸ்ட்டை லாக் பண்ண முடியும். லாக் பண்ணிட்டா, மத்த ஏஜென்ட்ஸ் அந்த போஸ்ட்டை பாக்கவும் முடியாது, கஸ்டமரை தொடர்பு கொள்ளவும் முடியாது. Key வாங்க மறக்காதீங்க. எந்த சந்தேகம் இருந்தாலும், உங்களுக்கு ஏதாவது தேவைப்பட்டால், Settings-க்கு போய் owner-க்கு மெசேஜ் அனுப்புங்க.",
  },
  incharge: {
    en: "When an agent posts work, it comes to you. Take it before the other incharges, get the key from them and lock it. After locking, no other incharge can take it. Then go to My posts, create your own post and send it to people. Any doubt or anything you need, go to Settings and message the owner.",
    ta: "ஏஜென்ட் வேலை போஸ்ட் போட்டா, அது உங்களுக்கு வரும். மத்த இன்சார்ஜ்களுக்கு முன்னாடி எடுத்துக்கோங்க, அவங்ககிட்ட key வாங்கி லாக் பண்ணுங்க. லாக் பண்ணிட்டா, வேற யாரும் அதை எடுக்க முடியாது. அப்புறம் My posts-க்கு போய், உங்க சொந்த போஸ்ட் போட்டு மக்களுக்கு அனுப்புங்க. எந்த சந்தேகம் இருந்தாலும், உங்களுக்கு ஏதாவது தேவைப்பட்டால், Settings-க்கு போய் owner-க்கு மெசேஜ் அனுப்புங்க.",
  },
  worker: {
    en: "Work will come to you. Tap I'll come and message them. Also invite your friends who do this work. Any doubt or anything you need, go to Settings and message the owner.",
    ta: "வேலை உங்களுக்கு தானா வரும். 'I'll come' தட்டி, அவங்களுக்கு மெசேஜ் அனுப்புங்க. இந்த வேலை செய்யிற உங்க நண்பர்களையும் invite பண்ணுங்க. எந்த சந்தேகம் இருந்தாலும், உங்களுக்கு ஏதாவது தேவைப்பட்டால், Settings-க்கு போய் owner-க்கு மெசேஜ் அனுப்புங்க.",
  },
};

export const guideLine = (role: string, lang: string) => {
  const l = LINES[role] ?? LINES.customer;
  // Tamil is the default. English only when English was chosen; a mixed setting
  // reads Tamil out loud.
  return lang === "en" ? l.en : l.ta;
};

// The phone's own voice, free. Tamil when the app is in Tamil and the phone has a
// Tamil voice; otherwise English, quietly.
function speak(text: string, spoken: string, wantTamil: boolean, onEnd: () => void, onStart: () => void) {
  const synth = window.speechSynthesis;
  if (!synth) return onEnd();
  synth.cancel();
  const voices = synth.getVoices();
  const taVoice = voices.find((v) => (v.lang || "").toLowerCase().startsWith("ta"));
  const enVoice =
    voices.find((v) => (v.lang || "").toLowerCase() === "en-in") ??
    voices.find((v) => (v.lang || "").toLowerCase().startsWith("en"));
  const u = new SpeechSynthesisUtterance();
  if (wantTamil && taVoice) {
    u.text = spoken;
    u.voice = taVoice;
    u.lang = taVoice.lang;
  } else {
    // No Tamil voice on this phone: say it in English rather than say nothing.
    u.text = text;
    u.lang = enVoice?.lang || "en-IN";
    if (enVoice) u.voice = enVoice;
  }
  u.rate = 0.97;
  u.pitch = 1.05;
  u.onstart = onStart;
  u.onend = onEnd;
  u.onerror = onEnd;
  synth.speak(u);
}

// The mascot: a round little guide with a cap, blinking and bobbing, and a mouth
// that moves while it talks.
function Mascot({ talking }: { talking: boolean }) {
  return (
    <svg viewBox="0 0 96 96" width="76" height="76" aria-hidden="true" className={"mascot" + (talking ? " talking" : "")}>
      <defs>
        <linearGradient id="mbody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#60a5fa" />
          <stop offset="1" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      <ellipse cx="48" cy="88" rx="20" ry="4" fill="#000" opacity="0.25" />
      <g className="mascot-bob">
        {/* body */}
        <rect x="30" y="58" width="36" height="26" rx="12" fill="url(#mbody)" />
        {/* head */}
        <circle cx="48" cy="40" r="24" fill="url(#mbody)" />
        {/* cap */}
        <path d="M26 32a22 22 0 0 1 44 0z" fill="#f59e0b" />
        <rect x="22" y="31" width="52" height="6" rx="3" fill="#fbbf24" />
        {/* eyes */}
        <g className="mascot-eyes">
          <circle cx="40" cy="42" r="3.6" fill="#0b1220" />
          <circle cx="56" cy="42" r="3.6" fill="#0b1220" />
          <circle cx="41.2" cy="40.8" r="1.2" fill="#fff" />
          <circle cx="57.2" cy="40.8" r="1.2" fill="#fff" />
        </g>
        {/* cheeks */}
        <circle cx="34" cy="49" r="3.2" fill="#f87171" opacity="0.45" />
        <circle cx="62" cy="49" r="3.2" fill="#f87171" opacity="0.45" />
        {/* mouth */}
        <ellipse className="mascot-mouth" cx="48" cy="52" rx="6" ry="2.6" fill="#0b1220" />
        {/* waving arm */}
        <g className="mascot-arm">
          <rect x="64" y="60" width="12" height="6" rx="3" fill="#60a5fa" transform="rotate(-25 64 60)" />
        </g>
      </g>
    </svg>
  );
}

// The guide card: the mascot, its words, a button to hear them, and a way to close.
const LANG_KEY = "cc-guide-lang";

export function GuideCard({
  role,
  onClose,
}: {
  role: Role | string;
  lang?: string;
  onClose: () => void;
}) {
  // Tamil for everyone unless that person chose English for the guide themselves.
  const [picked, setPicked] = useState<string>(() => {
    try {
      return localStorage.getItem(LANG_KEY) || "ta";
    } catch {
      return "ta";
    }
  });
  const choose = (v: string) => {
    setPicked(v);
    try {
      localStorage.setItem(LANG_KEY, v);
    } catch {
      // private mode: the choice lasts this visit
    }
    window.speechSynthesis?.cancel();
    setTalking(false);
    setHeard(false);
  };
  const [talking, setTalking] = useState(false);
  const [heard, setHeard] = useState(false);
  const text = guideLine(role, picked);
  const english = (LINES[role] ?? LINES.customer).en;
  const spoken = useRef(false);
  // It only hides itself when it really spoke: a phone with no voice keeps the card.
  const started = useRef(false);

  useEffect(() => {
    // Voices arrive a moment after the page on some phones.
    const load = () => window.speechSynthesis?.getVoices();
    load();
    window.speechSynthesis?.addEventListener?.("voiceschanged", load);
    return () => {
      window.speechSynthesis?.cancel();
      window.speechSynthesis?.removeEventListener?.("voiceschanged", load);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // It speaks as soon as it appears. A phone that will not speak without a tap keeps
  // the card on screen with its button, so nothing is lost.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const synth = window.speechSynthesis;
      if (!synth) return;
      setTalking(true);
      setHeard(true);
      spoken.current = true;
      speak(
        english,
        text,
        picked !== "en",
        () => {
          setTalking(false);
          if (started.current) window.setTimeout(onClose, 500);
        },
        () => {
          started.current = true;
        }
      );
      window.setTimeout(() => {
        if (!synth.speaking && !synth.pending) setTalking(false);
      }, 1500);
    }, 450);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const talk = () => {
    if (talking) {
      window.speechSynthesis?.cancel();
      setTalking(false);
      return;
    }
    setTalking(true);
    setHeard(true);
    spoken.current = true;
    speak(
      english,
      text,
      picked !== "en",
      () => {
        setTalking(false);
        if (started.current) window.setTimeout(onClose, 500);
      },
      () => {
        started.current = true;
      }
    );
  };

  return (
    <div className="guide" role="dialog" aria-label="How this works" data-no-i18n>
      <div className="guide-bubble">
        <button className="guide-x" aria-label="Close the guide" onClick={onClose}>
          ✕
        </button>
        <div className="guide-title">
          {picked === "en" ? "How this works" : "இது எப்படி வேலை செய்யும்"}
          <span className="guide-lang">
            <button type="button" className={picked === "ta" ? "on" : ""} onClick={() => choose("ta")}>தமிழ்</button>
            <button type="button" className={picked === "en" ? "on" : ""} onClick={() => choose("en")}>English</button>
          </span>
        </div>
        <p className="guide-text">{text}</p>
        <div className="row" style={{ marginTop: 8, gap: 8 }}>
          <button className="small" style={{ flex: 1 }} onClick={talk}>
            {talking ? "Stop" : heard ? "Hear it again" : "🔊 Hear it"}
          </button>
          <button className="ghost small" style={{ flex: 1 }} onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
      <button className="guide-mascot" aria-label="Hear how this works" onClick={talk}>
        <Mascot talking={talking} />
      </button>
    </div>
  );
}

// The small question mark that brings the guide back at any time.
export function GuideButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button className="guide-help" aria-label="How this works" onClick={onOpen}>
      <svg viewBox="0 0 96 96" width="30" height="30" aria-hidden="true">
        <circle cx="48" cy="46" r="30" fill="#3b82f6" />
        <path d="M22 30a26 26 0 0 1 52 0z" fill="#f59e0b" />
        <rect x="18" y="29" width="60" height="6" rx="3" fill="#fbbf24" />
        <circle cx="38" cy="48" r="4" fill="#0b1220" />
        <circle cx="58" cy="48" r="4" fill="#0b1220" />
        <ellipse cx="48" cy="60" rx="7" ry="3" fill="#0b1220" />
      </svg>
    </button>
  );
}
