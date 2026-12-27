import { useEffect, useRef, useState } from "react";

// The square you frame your face inside. The saved file is square too, so the
// round avatar can never push the face up or cut the top of the head off.
const VIEW = 288;
const OUT = 512;

// One crop step for every photo the app uploads: drag to move, pinch or slide to
// zoom, then the picture is drawn to a square canvas exactly as it was framed.
export function CropSheet({
  file,
  onCancel,
  onDone,
  title = "Frame your photo",
}: {
  file: File;
  onCancel: () => void;
  onDone: (blob: Blob) => void;
  title?: string;
}) {
  const [url, setUrl] = useState("");
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [saving, setSaving] = useState(false);
  // Every finger on the glass, so a pinch can zoom the way a phone does.
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number; mid: { x: number; y: number }; off: { x: number; y: number } } | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    setNat({ w: 0, h: 0 });
    setZoom(1);
    setOff({ x: 0, y: 0 });
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const base = nat.w && nat.h ? Math.max(VIEW / nat.w, VIEW / nat.h) : 1;
  const scale = base * zoom;
  const dispW = nat.w * scale;
  const dispH = nat.h * scale;
  const left = VIEW / 2 - dispW / 2 + off.x;
  const top = VIEW / 2 - dispH / 2 + off.y;

  const clampTo = (x: number, y: number, z = zoom) => {
    const s = base * z;
    const w = nat.w * s;
    const h = nat.h * s;
    const mx = Math.max(0, (w - VIEW) / 2);
    const my = Math.max(0, (h - VIEW) / 2);
    return { x: Math.min(mx, Math.max(-mx, x)), y: Math.min(my, Math.max(-my, y)) };
  };

  const onDown = (e: React.PointerEvent) => {
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    if (fingers.current.size === 2) {
      const [a, b] = [...fingers.current.values()];
      pinch.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        zoom,
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        off,
      };
    }
  };

  const onMove = (e: React.PointerEvent) => {
    if (!fingers.current.has(e.pointerId)) return;
    const before = fingers.current.get(e.pointerId)!;
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (fingers.current.size >= 2 && pinch.current) {
      const [a, b] = [...fingers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const z = Math.min(4, Math.max(1, pinch.current.zoom * (dist / pinch.current.dist)));
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      // Keep the point under the fingers under the fingers while the picture grows.
      const ratio = z / pinch.current.zoom;
      const nx = pinch.current.off.x * ratio + (mid.x - pinch.current.mid.x);
      const ny = pinch.current.off.y * ratio + (mid.y - pinch.current.mid.y);
      setZoom(z);
      setOff(clampTo(nx, ny, z));
      return;
    }

    if (fingers.current.size === 1) {
      setOff(clampTo(off.x + (e.clientX - before.x), off.y + (e.clientY - before.y)));
    }
  };

  const onUp = (e: React.PointerEvent) => {
    fingers.current.delete(e.pointerId);
    if (fingers.current.size < 2) pinch.current = null;
  };

  const changeZoom = (next: number) => {
    const z = Math.min(4, Math.max(1, next));
    setZoom(z);
    setOff((o) => clampTo(o.x, o.y, z));
  };

  const save = () => {
    const img = imgRef.current;
    if (!img) return;
    setSaving(true);
    const c = document.createElement("canvas");
    c.width = OUT;
    c.height = OUT;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const sx = -left / scale;
    const sy = -top / scale;
    const size = VIEW / scale;
    ctx.drawImage(img, sx, sy, size, size, 0, 0, OUT, OUT);
    c.toBlob((b) => {
      setSaving(false);
      if (b) onDone(b);
    }, "image/jpeg", 0.9);
  };

  return (
    <div className="cropsheet">
      <div className="cropbox">
        <h2>{title}</h2>
        <div
          className="cropview"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          {url && (
            <img
              ref={imgRef}
              src={url}
              alt=""
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                const w = el.naturalWidth;
                const h = el.naturalHeight;
                setNat({ w, h });
                // Start at the top of the picture, not the middle: a head sits at
                // the top, and that is the part that must never be cut.
                const b = Math.max(VIEW / w, VIEW / h);
                setOff({ x: 0, y: Math.max(0, (h * b - VIEW) / 2) });
              }}
              style={{ width: dispW || "auto", height: dispH || "auto", left, top }}
            />
          )}
          {/* The square that becomes the photo: everything outside it is dimmed. */}
          <div className="cropsquare" aria-hidden="true" />
        </div>
        <div className="crophint">Drag to move · pinch or slide to zoom</div>
        <input
          className="cropzoom"
          type="range"
          min={1}
          max={4}
          step={0.01}
          value={zoom}
          aria-label="Zoom"
          onChange={(e) => changeZoom(Number(e.target.value))}
        />
        <div className="row" style={{ marginTop: 12 }}>
          <button className="ghost" type="button" onClick={onCancel}>Cancel</button>
          <button type="button" onClick={save} disabled={!nat.w || saving}>
            {saving ? "Saving…" : "Use photo"}
          </button>
        </div>
      </div>
    </div>
  );
}
