// A small guide that greets a person once per role and says what that role is for.
// It is drawn in SVG and animated with CSS, so it costs a few hundred bytes and no
// video. It speaks with the phone's own voice: Tamil when the app is in Tamil, and
// English when the phone has no Tamil voice.
import { useEffect, useRef, useState } from "react";
import type { Role } from "./types";

type Line = { en: string; ta: string };

const LINES: Record<string, Line> = {
  customer: {
    en: "You are the customer. If you need work done, first put up a Post: the date, the time, the place, the work, how many people you need and your budget. Then the agents near you will message you. Talk to them and settle on one agent. Give him the Key he asks for and he locks your post. Once it is locked, nobody else can take it. After the work is done, give him a star. Any doubt, go to Settings and message the owner.",
    ta: "நீங்க கஸ்டமர். வேலை வேணும்னா முதல்ல ஒரு Post போடுங்க. எந்த தேதி, எந்த நேரம், எங்க, என்ன வேலை, எத்தனை பேர் வேணும், பட்ஜெட் எவ்வளவுன்னு எல்லாம் சொல்லிடுங்க. அப்புறம் பக்கத்துல இருக்கிற ஏஜென்ட்ஸ் உங்களுக்கு மெசேஜ் பண்ணுவாங்க. பேசி ஒரு ஏஜென்ட்டை முடிவு பண்ணுங்க. அவர் கேக்குற Key-ஐ குடுங்க, அவர் Post-ஐ lock பண்ணிடுவாரு. Lock ஆனதும் வேற யாரும் அதை எடுக்க முடியாது. வேலை முடிஞ்ச பிறகு அவருக்கு star குடுங்க. சந்தேகம் இருந்தா Settings-ல போய் owner-க்கு மெசேஜ் பண்ணிடுங்க.",
  },
  owner: {
    en: "You are the agent. Every post in your area shows on Home. Message the customer, settle the work, the head count and the money, then take the Key from the customer and lock the post with it. Once it is locked it is your work, and nobody else can take it. Then arrange the incharge the work needs. When the work is over, give the incharge a star.",
    ta: "நீங்க ஏஜென்ட். உங்க ஏரியால போடுற Post-எல்லாம் Home-ல தெரியும். கஸ்டமருக்கு மெசேஜ் பண்ணி, என்ன வேலை, எத்தனை பேர், எவ்வளவு பணம்னு பேசி முடிவு பண்ணுங்க. அப்புறம் கஸ்டமர் கிட்ட இருந்து Key வாங்குங்க. அந்த Key-ஐ வச்சு Post-ஐ lock பண்ணுங்க. Lock ஆனா அது உங்க வேலை தான், வேற யாரும் எடுக்க முடியாது. அப்புறம் வேலைக்கு தேவையான இன்சார்ஜ்-ஐ ஏற்பாடு பண்ணுங்க. வேலை முடிஞ்சதும் இன்சார்ஜ்-க்கு star குடுங்க.",
  },
  incharge: {
    en: "You are the incharge. Work the agent gives comes to you. Accept it, set how many people are needed and add workers. Once the people you need are in the group, take them to the site and finish the work. When you have brought them back home, press Close at the bottom and end the event. Then give each worker a star. Any doubt, tell the owner from Settings.",
    ta: "நீங்க இன்சார்ஜ். ஏஜென்ட் குடுக்குற வேலை உங்களுக்கு வரும். அதை accept பண்ணுங்க. எத்தனை பேர் வேணும்னு போட்டு, worker-ஐ சேருங்க. தேவையான ஆட்கள் எல்லாம் group-ல சேர்ந்ததும், அவங்களை கூட்டிட்டு போய் வேலையை முடிங்க. திரும்ப வீட்டுக்கு கூட்டிட்டு வந்ததும் கீழ Close போட்டு event-ஐ முடிங்க. அப்புறம் ஒவ்வொரு worker-க்கும் star குடுங்க. சந்தேகம் இருந்தா Settings-ல owner-க்கு சொல்லிடுங்க.",
  },
  worker: {
    en: "You are the worker. Work comes to you, so accept it, message the customer and join the group. Be there at the time you said and do the work well. When it is over the incharge gives you a star, and it shows on your profile. Any doubt, go to Settings and message the owner.",
    ta: "நீங்க worker. உங்களுக்கு வேலை தானா வரும், அதை accept பண்ணுங்க. அப்புறம் customer-க்கு ஒரு மெசேஜ் போட்டு, group-ல சேருங்க. சொன்ன நேரத்துக்கு போய் நல்லா வேலை பாருங்க. வேலை முடிஞ்சதும் இன்சார்ஜ் உங்களுக்கு star குடுப்பாங்க, அது உங்க profile-ல ஏறும். சந்தேகம் இருந்தா Settings-ல owner-க்கு மெசேஜ் பண்ணிடுங்க.",
  },
};

export const guideLine = (role: string, lang: string) => {
  const l = LINES[role] ?? LINES.customer;
  // Tamil is the default. English only when English was chosen; a mixed setting
  // reads Tamil out loud.
  return lang === "en" ? l.en : l.ta;
};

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
    setTalking(false);
    setHeard(false);
  };
  const [talking, setTalking] = useState(false);
  const [heard, setHeard] = useState(false);
  const text = guideLine(role, picked);
  // The clip for this role, played from the app itself. A recorded Tamil voice, so
  // the guide never sounds like a machine.
  const clip = "./audio/" + (role === "owner" ? "agent" : role) + ".mp3";
  const audio = useRef<HTMLAudioElement | null>(null);

  const talk = () => {
    const a = audio.current;
    if (!a) return;
    if (talking) {
      a.pause();
      a.currentTime = 0;
      setTalking(false);
      return;
    }
    a.currentTime = 0;
    setTalking(true);
    setHeard(true);
    void a.play().catch(() => setTalking(false));
  };

  // It says its piece on its own when it appears, and gets out of the way when the
  // clip ends. A phone that will not play without a tap keeps the card on screen.
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    const t = window.setTimeout(() => {
      a.currentTime = 0;
      setTalking(true);
      setHeard(true);
      void a.play().catch(() => setTalking(false));
    }, 500);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip]);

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
      <audio
        ref={audio}
        src={clip}
        preload="auto"
        onEnded={() => {
          setTalking(false);
          window.setTimeout(onClose, 600);
        }}
      />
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
