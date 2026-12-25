// One way to add a photo, with both choices: take one now, or pick one already
// on the phone. Every photo then goes through the crop step.
import { useRef, useState, type ChangeEvent, type ReactNode } from "react";

export function PhotoInput({
  onPick,
  disabled,
  label = "Add photo",
}: {
  onPick: (file: File) => void;
  disabled?: boolean;
  label?: string;
}) {
  const take = (el: HTMLInputElement | null) => {
    if (el) el.value = "";
  };
  return (
    <div className="photoinput">
      <div className="photoinput-label">{label}</div>
      <div className="photoinput-row">
        <label className="upload">
          <span>Camera</span>
          <input
            type="file"
            accept="image/*"
            capture="user"
            disabled={disabled}
            onClick={(e) => take(e.currentTarget)}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPick(f);
            }}
          />
        </label>
        <label className="upload">
          <span>Gallery</span>
          <input
            type="file"
            accept="image/*"
            disabled={disabled}
            onClick={(e) => take(e.currentTarget)}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onPick(f);
            }}
          />
        </label>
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
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const got = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setAsking(false);
    if (f) onPick(f);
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
            <button
              type="button"
              style={{ width: "100%", marginBottom: 8 }}
              onClick={() => {
                const el = cam.current;
                if (el) {
                  el.value = "";
                  el.click();
                }
              }}
            >
              Camera
            </button>
            <button
              type="button"
              style={{ width: "100%", marginBottom: 8 }}
              onClick={() => {
                const el = gal.current;
                if (el) {
                  el.value = "";
                  el.click();
                }
              }}
            >
              Gallery
            </button>
            <button type="button" className="ghost" style={{ width: "100%" }} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <input ref={cam} type="file" accept="image/*" capture="user" hidden onChange={got} />
      <input ref={gal} type="file" accept="image/*" hidden onChange={got} />
    </>
  );
}
