import { useEffect, useRef } from "react";

// One back control for the whole app: an arrow, no words, with a real tap target
// and a label screen readers can announce.
export function BackButton({ onClick, label = "Back" }: { onClick: () => void; label?: string }) {
  return (
    <button className="backbtn" onClick={onClick} aria-label={label} title={label}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M15 5l-7 7 7 7" />
      </svg>
    </button>
  );
}

// A tap on the empty space of a screen does what the back arrow does. Only pages
// that have somewhere to go back to mount this, and a tap on a card, a button, a
// field, a list row, a sheet or a dialog is never treated as empty space.
const NOT_BLANK =
  "button,a,input,textarea,select,label,summary,[role=button],[role=link],[role=switch],[role=tab],[role=checkbox],[role=option],[data-no-tap-back],.card,.item,.setrow,.person-row,.choice,.sheet,.modal,.tabbar,.topbar,[role=dialog]";

export function TapBackArea({ run }: { run: () => void }) {
  const held = useRef(run);
  held.current = run;
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t || typeof t.closest !== "function") return;
      if (t.closest(NOT_BLANK)) return;
      // A sheet, a dialog or a keyboard is on top: the tap belongs to it.
      if (document.querySelector(".sheet, .modal, [role=dialog]")) return;
      const a = document.activeElement as HTMLElement | null;
      if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable)) return;
      held.current();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
