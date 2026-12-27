// One way to add a photo, with both choices: take one now, or pick one already
// on the phone. Every photo then goes through the crop step.
//
// Both buttons are real labels wrapped around a real file input. A phone opens its
// own camera or gallery for a label tap every time; a script calling click() on a
// hidden input is what some Android browsers quietly ignore, which is why picking
// from the gallery stopped working.
import { useRef, useState, type ChangeEvent, type ReactNode } from "react";

function Picker({
  children,
  onPick,
  disabled,
  camera,
}: {
  children: ReactNode;
  onPick: (file: File) => void;
  disabled?: boolean;
  camera?: boolean;
}) {
  return (
    <label className={"upload picker" + (disabled ? " off" : "")}>
      <span>{children}</span>
      <input
        className="pickfile"
        type="file"
        accept="image/*"
        {...(camera ? { capture: "user" as const } : {})}
        disabled={disabled}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const f = e.target.files?.[0];
          // Cleared straight away, so picking the same photo twice still fires.
          e.target.value = "";
          if (f) onPick(f);
        }}
      />
    </label>
  );
}

export function PhotoInput({
  onPick,
  disabled,
  label = "Add photo",
}: {
  onPick: (file: File) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div className="photoinput">
      <div className="photoinput-label">{label}</div>
      <div className="photoinput-row">
        <Picker onPick={onPick} disabled={disabled} camera>
          Camera
        </Picker>
        <Picker onPick={onPick} disabled={disabled}>
          Gallery
        </Picker>
      </div>
    </div>
  );
}

// The photo itself is the button. Tapping it asks one question: camera or
// gallery. Nothing sits under the photo.
export function PhotoTap({
  onPick,
  disabled,
  children,
}: {
  onPick: (file: File) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  // A phone fires its click a moment after the finger lifts; without this the same
  // click lands on the sheet that just opened and closes it again.
  const openedAt = useRef(0);
  const got = (f: File) => {
    setAsking(false);
    onPick(f);
  };
  const ask = () => {
    if (disabled) return;
    openedAt.current = Date.now();
    setAsking(true);
  };
  const closeIfSettled = () => {
    if (Date.now() - openedAt.current < 400) return;
    setAsking(false);
  };
  return (
    <>
      <div
        className="phototap"
        role="button"
        tabIndex={0}
        aria-label="Add or change photo"
        onClick={ask}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            ask();
          }
        }}
      >
        {children}
      </div>
      {asking && (
        <div className="sheet" onClick={closeIfSettled}>
          <div className="sheet-card" onClick={(e) => e.stopPropagation()}>
            <h2 style={{ margin: "0 0 12px" }}>Add a photo</h2>
            <div className="photoinput-row" style={{ marginBottom: 8 }}>
              <Picker onPick={got} disabled={disabled} camera>
                Camera
              </Picker>
              <Picker onPick={got} disabled={disabled}>
                Gallery
              </Picker>
            </div>
            <button type="button" className="ghost" style={{ width: "100%" }} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </>
  );
}
